// In-memory stand-in for the whole backend (no Docker needed) so the app can be demoed/developed offline.
// Serves the REAL GraphQL schema + WebSocket protocol and reuses the real auth, ETA, validation, lab-flagging and
// notification code - including login, lockout, role checks and the access log.
// NOT the architecture being submitted: Postgres/Mongo/Redis/Kafka/Debezium are replaced by plain objects here.
import http from 'node:http';
import { GraphQLError } from 'graphql';
import { createBackend } from './core.js';
import { createYoga, createSchema } from 'graphql-yoga';
import { WebSocketServer } from 'ws';
import { typeDefs } from '../../services/bff/src/schema.js';
import { hashSecret, verifySecret, signToken, verifyToken, bearer, isStaff } from '../../services/common/src/auth.js';

const { resolvers, hub } = createBackend({ GraphQLError, hashSecret, verifySecret, signToken, verifyToken, isStaff });

const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers }), graphqlEndpoint: '/graphql', maskedErrors: false, cors: { origin: '*' },
  context: ({ request }) => ({ user: verifyToken(bearer(request.headers.get('authorization'))) }),
});
const server = http.createServer(yoga);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  const c = hub.add(ws);
  ws.on('message', (raw) => {
    try {
      const m = JSON.parse(raw.toString());
      if (m.type !== 'sub') return;
      const claims = verifyToken(m.token);
      if (!claims) { ws.send(JSON.stringify({ type: 'AUTH_ERROR' })); ws.close(4401, 'unauthenticated'); return; }
      c.patientId = claims.role === 'patient' ? claims.sub : null;
      c.staff = claims.role === 'doctor' || claims.role === 'nurse';
      c.manages = new Set(claims.doctorIds ?? []);
      c.doctorIds = new Set(Array.isArray(m.doctorIds) ? m.doctorIds.filter(Number.isInteger) : []);
      ws.send(JSON.stringify({ type: 'SUBSCRIBED' }));
    } catch { /* ignore */ }
  });
  ws.on('close', () => hub.remove(c));
});
const PORT = Number(process.env.PORT || 4000);
server.listen(PORT, () => console.log(`CareQ MOCK backend on http://localhost:${PORT}/graphql (WS /ws) - in-memory, no Docker`));
