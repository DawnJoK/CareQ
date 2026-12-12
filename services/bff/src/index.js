import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createYoga, createSchema } from 'graphql-yoga';
import { WebSocketServer } from 'ws';
import {
  promClient as client, createLogger, initMetrics, httpMetrics, metricsHandler, createKafka, withRetry, TOPICS, verifyToken, usingDefaultSecret,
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
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());
app.use(httpMetrics());
app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false, skip: (r) => r.path === '/metrics' }));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/metrics', metricsHandler);

// Alertmanager webhook: surfaces monitoring alerts in logs and in the demo UI.
app.post('/internal/alerts', (req, res) => {
  for (const a of req.body?.alerts ?? []) {
    alertsReceived.inc({ severity: a.labels?.severity ?? 'none' });
    recentAlerts.unshift({ name: a.labels?.alertname, status: a.status, summary: a.annotations?.summary, at: new Date().toISOString() });
    log.warn({ alert: a.labels?.alertname, status: a.status }, 'ALERT ' + (a.annotations?.summary ?? ''));
  }
  recentAlerts.splice(20);
  res.json({ ok: true });
});
app.get('/internal/alerts', (_req, res) => res.json(recentAlerts));

// Brute-force guard on top of the per-account lockout in core-api: at most 20 login attempts / minute / IP.
const loginLimiter = rateLimit({ windowMs: 60_000, limit: Number(process.env.LOGIN_RATE_LIMIT || 20), standardHeaders: true, legacyHeaders: false });
app.use('/graphql', (req, res, next) => (typeof req.body?.query === 'string' && /login\s*\(/.test(req.body.query) ? loginLimiter(req, res, next) : next()));

const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers }),
  context: ({ request }) => ({ auth: request.headers.get('authorization') }),
  graphqlEndpoint: '/graphql',
  maskedErrors: false,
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
