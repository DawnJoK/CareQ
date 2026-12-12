// Browser-only demo backend (used for the GitHub Pages build, EXPO_PUBLIC_DEMO=1).
// GitHub Pages can only serve static files, so the stand-in backend runs inside the page: same GraphQL schema, same
// permission, wait-time, availability, emergency and notification logic - data lives in memory and resets on reload.
// Sign-in here is NOT secure (everything is in the visitor's browser); real authentication lives in services/.
import { buildSchema, graphql, GraphQLError } from 'graphql';
import { setTransport } from '@careq/mfe-sdk';
import { createBackend } from '../../tools/mock-bff/core.js';
import { typeDefs } from '../../services/bff/src/schema.js';

const isStaff = (u) => u?.role === 'doctor' || u?.role === 'nurse';
const signToken = (claims, { expiresInSec = 3600 } = {}) => `demo.${btoa(encodeURIComponent(JSON.stringify({ ...claims, exp: Date.now() + expiresInSec * 1000 })))}`;
const verifyToken = (token) => {
  try {
    const claims = JSON.parse(decodeURIComponent(atob(String(token).replace(/^demo\./, ''))));
    return claims.exp > Date.now() ? claims : null;
  } catch { return null; }
};

const { resolvers, hub } = createBackend({
  GraphQLError, isStaff, signToken, verifyToken,
  hashSecret: (s) => `demo:${s}`, verifySecret: (s, h) => h === `demo:${s}`,
});

const schema = buildSchema(typeDefs);
for (const [type, fields] of Object.entries(resolvers)) {
  for (const [name, resolve] of Object.entries(fields)) {
    const field = schema.getType(type)?.getFields()[name];
    if (field) field.resolve = resolve;
  }
}

/** Stands in for the WebSocket: same messages, delivered in-page. */
function socket() {
  let client = null;
  const sock = {
    readyState: 0,
    send(raw) {
      const m = JSON.parse(raw);
      if (m.type !== 'sub') return;
      const claims = verifyToken(m.token);
      const deliver = (data) => setTimeout(() => sock.onmessage?.({ data }), 0);
      if (!claims) { deliver(JSON.stringify({ type: 'AUTH_ERROR' })); return; }
      client = client ?? hub.add({ readyState: 1, send: deliver });
      client.patientId = claims.role === 'patient' ? claims.sub : null;
      client.staff = isStaff(claims);
      client.manages = new Set(claims.doctorIds ?? []);
      client.doctorIds = new Set((m.doctorIds ?? []).filter(Number.isInteger));
    },
    close() {
      if (client) hub.remove(client);
      client = null; sock.readyState = 3;
      setTimeout(() => sock.onclose?.(), 0);
    },
  };
  setTimeout(() => { sock.readyState = 1; sock.onopen?.(); }, 0);
  return sock;
}

setTransport({
  async request({ query, variables }, token) {
    const result = await graphql({ schema, source: query, variableValues: variables, contextValue: { user: verifyToken(token) } });
    return JSON.parse(JSON.stringify(result)); // same plain shape the HTTP API returns
  },
  socket,
});
