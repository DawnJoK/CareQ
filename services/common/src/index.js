// Shared building blocks: structured logging (PHI-safe), Prometheus metrics, Kafka + Redis clients.
import pino from 'pino';
import client from 'prom-client';
import { Kafka, logLevel } from 'kafkajs';
import Redis from 'ioredis';

export * from './auth.js';
export * from './demo-accounts.js';

/** JSON logger. PHI fields are redacted so logs shipped to Loki never contain patient identity. */
export function createLogger(service) {
  return pino({
    level: process.env.LOG_LEVEL || 'info',
    base: { service },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: ['*.phone', '*.patientName', '*.name', 'phone', 'patientName', 'req.headers.authorization'],
      censor: '[REDACTED-PHI]',
    },
  });
}

export const promClient = client;
export const registry = client.register;

export function initMetrics(service) {
  registry.setDefaultLabels({ service });
  client.collectDefaultMetrics();
}

/** Express middleware: request count + latency histogram (feeds RED dashboards and alerts). */
export function httpMetrics() {
  const duration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request latency',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  });
  const total = new client.Counter({
    name: 'http_requests_total',
    help: 'HTTP requests',
    labelNames: ['method', 'route', 'status'],
  });
  return (req, res, next) => {
    const end = duration.startTimer();
    res.on('finish', () => {
      const route = (req.baseUrl || '') + (req.route?.path ?? 'unmatched');
      const labels = { method: req.method, route, status: String(res.statusCode) };
      end(labels);
      total.inc(labels);
    });
    next();
  };
}

export async function metricsHandler(_req, res) {
  res.set('Content-Type', registry.contentType);
  res.end(await registry.metrics());
}

export function createKafka(clientId) {
  const brokers = (process.env.KAFKA_BROKERS || 'localhost:19092').split(',');
  return new Kafka({ clientId, brokers, logLevel: logLevel.WARN, retry: { retries: 12, initialRetryTime: 500 } });
}

export function createRedis() {
  return new Redis(process.env.REDIS_URL || 'redis://localhost:6379', { maxRetriesPerRequest: 3 });
}

/** Retry an async connect step (brokers/db may still be booting). */
export async function withRetry(label, fn, log, attempts = 30, delayMs = 2000) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      log.warn({ attempt: i, err: err.message }, `${label} not ready, retrying`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

/** Cache-aside helper: read Redis, fall back to loader, store with TTL. Tracks hit/miss. */
const cacheCounter = new client.Counter({
  name: 'cache_requests_total',
  help: 'Cache lookups',
  labelNames: ['result'],
});
export async function cacheAside(redis, key, ttlSeconds, loader, { bypass = false } = {}) {
  if (!bypass) {
    const hit = await redis.get(key).catch(() => null);
    if (hit) {
      cacheCounter.inc({ result: 'hit' });
      return JSON.parse(hit);
    }
  }
  cacheCounter.inc({ result: bypass ? 'bypass' : 'miss' });
  const value = await loader();
  await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => {});
  return value;
}

export const TOPICS = {
  TOKEN_CDC: 'clinic.public.tokens',
  AVAILABILITY_CDC: 'clinic.public.doctor_unavailability',
  NOTIFICATIONS: 'notifications',
  LAB_RESULTS: 'lab.results',
};
