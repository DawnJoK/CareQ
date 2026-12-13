import { GraphQLError } from 'graphql';

const CORE = process.env.CORE_API_URL || 'http://localhost:3001';
const LAB = process.env.LAB_API_URL || 'http://localhost:3002';

const CODES = { 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 429: 'TOO_MANY_ATTEMPTS' };

/** Calls an internal service, forwarding the caller's bearer token so the service enforces authorization itself. */
async function call(base, path, { method = 'GET', body, auth } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = auth;
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const message = r.status === 401 ? 'Please sign in again.' : r.status === 403 ? 'You do not have permission to do that.' : (data.error || 'Request failed');
    throw new GraphQLError(message, { extensions: { code: CODES[r.status] || 'BAD_REQUEST' } });
  }
  return data;
}

const withAlerts = (r) => ({ ...r, hasAlerts: r.values.some((v) => v.status === 'high' || v.status === 'low') });
/** Record that a clinician read data held outside core-api. Patients get a 403 here, which is ignored. */
const noteAccess = (auth, patientId, action) => call(CORE, '/audit', { method: 'POST', body: { patientId, action }, auth }).catch(() => {});

export const resolvers = {
  Query: {
    me: (_p, _a, { auth }) => call(CORE, '/me', { auth }),
    doctors: (_p, _a, { auth }) => call(CORE, '/doctors', { auth }),
    queue: (_p, { doctorId }, { auth }) => call(CORE, `/queue/${doctorId}`, { auth }),
    searchPatients: (_p, { q }, { auth }) => call(CORE, `/patients?q=${encodeURIComponent(q || '')}`, { auth }),
    patient: (_p, { id }, { auth }) => call(CORE, `/patients/${id}`, { auth }),
    myTokens: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/tokens`, { auth }),
    appointments: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/appointments`, { auth }),
    prescriptions: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/prescriptions`, { auth }),
    todaysCheckins: (_p, { patientId }, { auth }) => call(LAB, `/patients/${patientId}/checkins`, { auth }),
    labReports: async (_p, { patientId }, { auth }) => {
      const reports = await call(LAB, `/patients/${patientId}/reports`, { auth });
      await noteAccess(auth, patientId, 'VIEW_LABS');
      return reports.map(withAlerts);
    },
    vitals: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/vitals`, { auth }),
    visitNotes: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/notes`, { auth }),
    accessLog: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/access-log`, { auth }),
  },
  Mutation: {
    login: (_p, { type, id, secret }) => call(CORE, '/auth/login', { method: 'POST', body: { type, id, secret } }),
    takeToken: async (_p, { doctorId, patientId, priority, emergencyReason }, { auth }) => {
      await call(CORE, '/tokens', { method: 'POST', body: { doctorId, patientId, priority, emergencyReason }, auth });
      const pid = patientId ?? (await call(CORE, '/me', { auth })).id;
      return (await call(CORE, `/patients/${pid}/tokens`, { auth })).find((t) => t.doctorId === doctorId);
    },
    reviewEmergency: async (_p, { tokenId, confirm }, { auth }) => (await call(CORE, `/tokens/${tokenId}/triage`, { method: 'POST', body: { confirm }, auth })).ok,
    advanceQueue: async (_p, { doctorId }, { auth }) => {
      const { nowServing } = await call(CORE, `/doctors/${doctorId}/next`, { method: 'POST', auth });
      return nowServing ? { tokenId: nowServing.id, number: nowServing.number } : null;
    },
    markNoShow: async (_p, { tokenId }, { auth }) => (await call(CORE, `/tokens/${tokenId}/no-show`, { method: 'POST', auth })).ok,
    bookAppointment: async (_p, args, { auth }) => {
      const created = await call(CORE, '/appointments', { method: 'POST', body: args, auth });
      const pid = args.patientId ?? (await call(CORE, '/me', { auth })).id;
      return (await call(CORE, `/patients/${pid}/appointments`, { auth })).find((a) => a.id === created.id);
    },
    checkInMedication: async (_p, args, { auth }) => (await call(LAB, '/checkins', { method: 'POST', body: args, auth })).ok,
    uploadLabReport: async (_p, args, { auth }) => withAlerts(await call(LAB, '/reports', { method: 'POST', body: args, auth })),
    registerPatient: (_p, args, { auth }) => call(CORE, '/patients', { method: 'POST', body: args, auth }),
    resetPatientPin: (_p, { patientId }, { auth }) => call(CORE, `/patients/${patientId}/reset-pin`, { method: 'POST', auth }),
    recordVitals: async (_p, { patientId, input }, { auth }) => (await call(CORE, `/patients/${patientId}/vitals`, { method: 'POST', body: input, auth })).ok,
    addVisitNote: async (_p, { patientId, note }, { auth }) => (await call(CORE, `/patients/${patientId}/notes`, { method: 'POST', body: { note }, auth })).ok,
    setAvailability: (_p, { doctorId, ...body }, { auth }) => call(CORE, `/doctors/${doctorId}/availability`, { method: 'POST', body, auth }),
    extendAvailability: (_p, { id, addMinutes }, { auth }) => call(CORE, `/availability/${id}`, { method: 'PATCH', body: { addMinutes }, auth }),
    endAvailability: async (_p, { id }, { auth }) => (await call(CORE, `/availability/${id}/end`, { method: 'POST', auth })).ok,
    addPrescription: async (_p, { patientId, input }, { auth }) => {
      await call(CORE, `/patients/${patientId}/prescriptions`, { method: 'POST', body: input, auth });
      return true;
    },
  },
  Availability: {},
  LabReport: { createdAt: (r) => new Date(r.createdAt).toISOString() },
  Vital: { recordedAt: (v) => new Date(v.recordedAt).toISOString() },
  VisitNote: { createdAt: (n) => new Date(n.createdAt).toISOString() },
  AccessEntry: { at: (a) => new Date(a.at).toISOString() },
};
