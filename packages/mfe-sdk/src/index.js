// Shared contract between the shell and every micro-frontend: API client, push channel, event bus, theme, session.
import { createContext, useContext, useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { translate } from './i18n.js';

export * from './i18n.js';
export * from './platform.js';
export * from './phrases.js';
export * from './motion.js';

// 'same-origin': the web server that serves the app also forwards /graphql and /ws (tools/serve-dist.mjs with API_PROXY).
const CONFIGURED = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000';
export const API_URL = CONFIGURED === 'same-origin' && typeof window !== 'undefined' ? window.location.origin : CONFIGURED;

let authToken = null;

// How requests reach the backend. Swapped out by the browser-only demo (apps/shell/demo-backend.js).
let transport = {
  async request(body, token) {
    const res = await fetch(`${API_URL}/graphql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    return res.json();
  },
  socket: () => new WebSocket(API_URL.replace(/^http/, 'ws') + '/ws'),
};
export const setTransport = (t) => { transport = t; };
export const getAuthToken = () => authToken;

export async function gql(query, variables = {}) {
  const json = await transport.request({ query, variables }, authToken);
  if (json.errors?.length) {
    const code = json.errors[0].extensions?.code;
    if (code === 'UNAUTHENTICATED' && authToken) bus.emit('auth:expired');
    const err = new Error(json.errors[0].message);
    err.code = code;
    throw err;
  }
  return json.data;
}

// ---- tiny event bus (MFE <-> MFE <-> shell, no direct imports between MFEs) ----
const listeners = new Map();
export const bus = {
  on(evt, fn) { (listeners.get(evt) ?? listeners.set(evt, new Set()).get(evt)).add(fn); return () => listeners.get(evt)?.delete(fn); },
  emit(evt, payload) { listeners.get(evt)?.forEach((fn) => fn(payload)); },
};

// ---- push channel (WebSocket via the BFF; identity comes from the signed token, not from the client) ----
let ws = null; let boards = []; let retry = 1000; let wanted = false;
function connect() {
  if (!wanted || !authToken) return;
  const socket = transport.socket();
  ws = socket;
  socket.onopen = () => { retry = 1000; socket.send(JSON.stringify({ type: 'sub', token: authToken, doctorIds: boards })); bus.emit('push:status', 'online'); };
  socket.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data);
      if (m.type === 'AUTH_ERROR') { bus.emit('auth:expired'); return; }
      if (m.type !== 'SUBSCRIBED') bus.emit('push', m);
    } catch { /* ignore */ }
  };
  socket.onclose = () => { bus.emit('push:status', 'offline'); if (ws === socket && wanted) { setTimeout(connect, retry); retry = Math.min(retry * 2, 15000); } };
  socket.onerror = () => socket.close();
}
/** Set (or clear, with null) the signed-in user's token. Reconnects the push channel under the new identity. */
export function setAuthToken(token) {
  authToken = token;
  wanted = !!token;
  const old = ws; ws = null;
  if (old) { try { old.close(); } catch { /* ignore */ } }
  if (token) connect(); else bus.emit('push:status', 'offline');
}
export function subscribePush({ doctorIds = [] } = {}) {
  boards = doctorIds; wanted = true;
  if (!ws) connect(); else if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'sub', token: authToken, doctorIds: boards }));
}
export function usePush(filter, handler) {
  useEffect(() => bus.on('push', (m) => { if (!filter || filter(m)) handler(m); }), []);
}

// ---- session + theme (large type + high contrast for elderly patients) ----
export const SessionContext = createContext({ user: null, patientId: null, fontScale: 1, lang: 'en' });
export const useSession = () => useContext(SessionContext);
/** Translation hook bound to the session language: t('ahead', { n: 3 }) */
export function useT() { const { lang } = useContext(SessionContext); return (key, vars) => translate(lang, key, vars); }

export const colors = {
  bg: '#F5F7FA', card: '#FFFFFF', ink: '#0F1F33', muted: '#5B6B7F', primary: '#0A6EBD', primaryDark: '#084F87', primaryInk: '#FFFFFF',
  ok: '#12805C', okSoft: '#E4F5EE', warn: '#B45309', warnSoft: '#FEF3E2', bad: '#C0362C', badSoft: '#FDECEA',
  line: '#E3E9F0', soft: '#EAF3FB', teal: '#0E9F8E',
};
export const radius = { sm: 10, md: 14, lg: 20 };
export function useBreakpoint() {
  const { width } = useWindowDimensions();
  return { width, isDesktop: width >= 1024, isTablet: width >= 700 };
}
export const size = (base, scale) => Math.round(base * scale);

// In-memory stale-while-revalidate cache: screens you've visited show instantly and refresh in the background.
const asyncCache = new Map();
export const clearAsyncCache = () => asyncCache.clear();

export function useAsync(fn, deps = [], cacheKey) {
  const key = cacheKey ? `${cacheKey}|${JSON.stringify(deps)}` : null;
  const [state, set] = useState(() => {
    const hit = key ? asyncCache.get(key) : undefined;
    return hit !== undefined ? { loading: false, data: hit, error: null } : { loading: true, data: null, error: null };
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const hit = key ? asyncCache.get(key) : undefined;
    set((s) => ({ ...s, loading: hit === undefined && !s.data, ...(hit !== undefined ? { data: hit } : {}) }));
    fn().then((data) => {
      if (key) asyncCache.set(key, data);
      if (live) set({ loading: false, data, error: null });
    }).catch((error) => live && set({ loading: false, data: null, error }));
    return () => { live = false; };
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}
