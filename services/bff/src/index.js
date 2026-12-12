import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createYoga, createSchema } from 'graphql-yoga';
import { WebSocketServer } from 'ws';
import {
  promClient as client, createLogger, initMetrics, httpMetrics, metricsHandler, createKafka, withRetry, TOPICS, verifyToken, usingDefaultSecret, bearer, isStaff,
} from '@careq/common';
import { typeDefs } from './schema.js';
import { resolvers } from './resolvers.js';
import { Hub } from './hub.js';

const log = createLogger('bff');
initMetrics('bff');
const PORT = Number(process.env.PORT || 4000);

const wsClients = new client.Gauge({ name: 'bff_ws_clients', help: 'Connected websocket clients' });
const pushed = new client.Counter({ name: 'bff_push_delivered_total', help: 'Push messages delivered to clients', labelNames: ['type'] });
const alertsReceived = new client.Counter({ name: 'bff_alerts_received_total', help: 'Alertmanager webhooks', labelNames: ['severity'] });

const hub = new Hub();
const recentAlerts = [];

const app = express();
// Content Security Policy stays on; the extra sources are only what the GraphiQL playground at /graphql loads.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'script-src': ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
      'style-src': ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
      'img-src': ["'self'", 'data:', 'https://raw.githubusercontent.com'],
    },
  },
}));
// Browsers may only call this API from the listed web origins (native apps send no Origin and are unaffected).
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:8081').split(',').map((o) => o.trim());
app.use(cors({ origin: (origin, done) => done(null, ALLOWED_ORIGINS.includes(origin)) }));
app.use(express.json());
app.use(httpMetrics());
app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false, skip: (r) => r.path === '/metrics' }));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/metrics', metricsHandler);

// Alertmanager webhook: surfaces monitoring alerts in logs and in the demo UI.
/** Webhook text is untrusted: single line, bounded length, before it is logged or shown. */
const clean = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, 200);
// The webhook listens on its own port, which only the monitoring network can reach (not published by docker compose),
// so nobody on the outside can inject fake alerts.
const internal = express();
internal.use(express.json({ limit: '100kb' }));
internal.post('/internal/alerts', (req, res) => {
  for (const a of (Array.isArray(req.body?.alerts) ? req.body.alerts : []).slice(0, 20)) {
    const severity = ['critical', 'warning', 'info'].find((x) => x === a?.labels?.severity) ?? 'none';
    const name = clean(a?.labels?.alertname);
    const status = clean(a?.status);
    const summary = clean(a?.annotations?.summary);
    alertsReceived.inc({ severity });
    recentAlerts.unshift({ name, status, summary, at: new Date().toISOString() });
    log.warn({ alert: name, status, summary }, 'ALERT received');
  }
  recentAlerts.splice(20);
  res.json({ ok: true });
});
internal.listen(Number(process.env.INTERNAL_PORT || 4001), () => log.info('alert webhook listening (internal)'));
// Reading the recent alerts is for signed-in clinicians only.
app.get('/internal/alerts', (req, res) => (isStaff(verifyToken(bearer(req.headers.authorization))) ? res.json(recentAlerts) : res.status(401).json({ error: 'unauthenticated' })));

// Brute-force guard on top of the per-account lockout in core-api: at most 20 login attempts / minute / IP.
const loginLimiter = rateLimit({ windowMs: 60_000, limit: Number(process.env.LOGIN_RATE_LIMIT || 20), standardHeaders: true, legacyHeaders: false });
app.use('/graphql', (req, res, next) => (typeof req.body?.query === 'string' && /login\s*\(/.test(req.body.query) ? loginLimiter(req, res, next) : next()));

const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers }),
  context: ({ request }) => ({ auth: request.headers.get('authorization') }),
  graphqlEndpoint: '/graphql',
  maskedErrors: false,
  cors: false, // the express cors() above is the single CORS policy
  logging: { debug: () => {}, info: () => {}, warn: (...a) => log.warn(a), error: (...a) => log.error(a) },
});
app.use('/graphql', yoga);

const server = http.createServer(app);

// Real-time push channel: clients send {type:'sub', patientId, doctorIds:[..]}
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  const c = hub.add(ws);
  wsClients.inc();
  ws.on('message', (raw) => {
    try {
      const m = JSON.parse(raw.toString());
      if (m.type === 'sub') {
        // Identity comes from the verified token, never from the client's claim about who it is.
        const claims = verifyToken(m.token);
        if (!claims) { ws.send(JSON.stringify({ type: 'AUTH_ERROR' })); ws.close(4401, 'unauthenticated'); return; }
        c.patientId = claims.role === 'patient' ? claims.sub : null;
        c.staff = claims.role === 'doctor' || claims.role === 'nurse';
        c.manages = new Set(claims.doctorIds ?? []);
        c.doctorIds = new Set(Array.isArray(m.doctorIds) ? m.doctorIds.filter(Number.isInteger) : []);
        ws.send(JSON.stringify({ type: 'SUBSCRIBED' }));
      }
    } catch { /* ignore malformed */ }
  });
  ws.on('close', () => { hub.remove(c); wsClients.dec(); });
});

// Kafka -> websocket bridge
const consumer = createKafka('bff').consumer({ groupId: `bff-${process.pid}-${Date.now()}` }); // each BFF instance gets every event
await withRetry('kafka consumer', async () => { await consumer.connect(); await consumer.subscribe({ topic: TOPICS.NOTIFICATIONS, fromBeginning: false }); }, log);
await consumer.run({
  eachMessage: async ({ message }) => {
    const n = JSON.parse(message.value.toString());
    const sent = hub.dispatch(n);
    if (sent) pushed.inc({ type: n.type }, sent);
  },
});

if (usingDefaultSecret()) log.warn('JWT_SECRET is the built-in development value. Set a strong secret before any real deployment.');
server.listen(PORT, () => log.info({ port: PORT }, 'BFF listening (GraphQL /graphql, WS /ws)'));
