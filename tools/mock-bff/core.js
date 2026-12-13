// The stand-in backend's data and resolvers, with no Node-only dependencies, so the same code runs in the
// local mock server (server.js) and inside the browser for the hosted demo (apps/shell/demo-backend.js).
// GraphQL's error class and the auth functions are passed in by whichever host runs it.
import { Hub } from '../../services/bff/src/hub.js';
import { estimateWaitMinutes, leaveInMinutes, nextAverage, adjustForBlocks } from '../../services/core-api/src/estimate.js';
import { checkVitals, checkNote, checkPrescription, maskName, checkAvailability, checkExtend, checkEmergency, checkNewPatient, MAX_EMERGENCIES_PER_DAY } from '../../services/core-api/src/validate.js';
import { flagValue, plainSummary } from '../../services/lab-service/src/ranges.js';
import { queueNotification, labNotification, availabilityNotification, emergencyAlert, emergencyRegistered, triageUpdate } from '../../services/stream-processor/src/notify.js';
import { DEMO_PATIENTS, DEMO_STAFF } from '../../services/common/src/demo-accounts.js';

// Six random digits, every value equally likely. Web Crypto exists in Node and in the browser, where this also runs.
// Takes 20 random bits (0..1048575) and draws again if over 999999: reducing with % would favour some PINs.
function randomPin() {
  const word = new Uint32Array(1);
  let n;
  do { globalThis.crypto.getRandomValues(word); n = word[0] >>> 12; } while (n >= 1_000_000);
  return String(n).padStart(6, '0');
}

export function createBackend({ GraphQLError, hashSecret, verifySecret, signToken, verifyToken: _verifyToken, isStaff }) {
  const fail = (code, message) => new GraphQLError(message, { extensions: { code } });
  const TTL = 3600;

  // ---------- data ----------
  const doctors = [
    { id: 1, name: 'Dr. Anita Rao', specialty: 'General Medicine', room: 'Room 101', avgConsultMin: 8 },
    { id: 2, name: 'Dr. Vikram Nair', specialty: 'Cardiology', room: 'Room 204', avgConsultMin: 15 },
    { id: 3, name: 'Dr. Meera Iyer', specialty: 'Diabetology', room: 'Room 112', avgConsultMin: 12 },
  ];
  const patients = [['Lakshmi Devi', 72], ['Ramesh Kumar', 68], ['Sara Thomas', 45], ['Arjun Menon', 33], ['Fatima Beevi', 77]]
    .map(([name, age], i) => ({ id: i + 1, name, age, cardNumber: DEMO_PATIENTS[i].cardNumber, pinHash: hashSecret(DEMO_PATIENTS[i].pin) }));
  const staff = DEMO_STAFF.map((s, i) => ({ id: i + 1, ...s, passwordHash: hashSecret(s.password) }));

  let tokenSeq = 0;
  const tokens = [];
  const addToken = (doctorId, patientId, status = 'waiting', priority = false, em = null, triageStatus = 'none') => {
    const number = tokens.filter((t) => t.doctorId === doctorId).length + 1;
    const t = { id: ++tokenSeq, doctorId, patientId, number, status, priority, emergencyReason: em?.reason ?? null, triageLevel: em?.level ?? null, triageStatus, createdAt: Date.now(), startedAt: status === 'in_consult' ? Date.now() - 3 * 60000 : null };
    tokens.push(t); return t;
  };
  addToken(1, 2, 'in_consult'); addToken(1, 3); addToken(1, 4); addToken(1, 5);
  addToken(2, 5, 'in_consult');

  const rx = [
    [1, 3, 'Metformin 500mg', '1 tablet', 1, 0, 1, 1, 4], [1, 1, 'Amlodipine 5mg', '1 tablet', 1, 0, 0, 0, 20], [1, 1, 'Vitamin D3 60k IU', '1 capsule', 0, 1, 0, 1, 9],
    [2, 2, 'Atorvastatin 20mg', '1 tablet', 0, 0, 1, 0, 3], [2, 2, 'Aspirin 75mg', '1 tablet', 1, 0, 0, 1, 25],
  ].map(([patientId, doctorId, medicine, dosage, m, a, n, f, left], i) => ({ id: i + 1, patientId, doctorId, medicine, dosage, morning: !!m, afternoon: !!a, night: !!n, withFood: !!f, pillsRemaining: left }));
  const checkins = [];
  const appointments = [];
  const vitals = [
    { id: 1, patientId: 1, recordedBy: 'Nurse Joy Thomas', bpSystolic: 148, bpDiastolic: 92, pulse: 78, spo2: 96, tempC: 36.8, weightKg: 61.5, recordedAt: new Date(Date.now() - 7 * 864e5).toISOString() },
    { id: 2, patientId: 1, recordedBy: 'Nurse Joy Thomas', bpSystolic: 142, bpDiastolic: 88, pulse: 76, spo2: 97, tempC: 36.7, weightKg: 61.2, recordedAt: new Date(Date.now() - 864e5).toISOString() },
  ];
  const notes = [{ id: 1, patientId: 1, author: 'Dr. Meera Iyer', note: 'HbA1c above target. Continue metformin, reduce refined carbohydrates, repeat HbA1c in 3 months. Review blood pressure at next visit.', createdAt: new Date(Date.now() - 7 * 864e5).toISOString() }];
  const labs = [];
  const audit = [];
  const mkLab = (patientId, testName, raw, daysAgo = 0) => {
    const values = raw.map(([name, value]) => ({ name, value, ...flagValue(name, value) }));
    const r = { id: String(labs.length + 1), patientId, testName, values, summary: plainSummary(values), createdAt: new Date(Date.now() - daysAgo * 864e5).toISOString() };
    labs.push(r); return r;
  };
  mkLab(1, 'Diabetes & Lipid Panel', [['HbA1c', 7.4], ['Fasting Glucose', 138], ['LDL', 126]], 7);

  const byUrgency = (a, b) => Number(b.priority) - Number(a.priority) || (a.triageLevel ?? 9) - (b.triageLevel ?? 9) || a.number - b.number;

  // ---------- doctor availability ----------
  let blockSeq = 0;
  const blocks = [];
  const mkBlock = (doctorId, reason, startsMs, endsMs, by, note = null) => {
    const b = { id: ++blockSeq, doctorId, reason, note, startsAt: new Date(startsMs).toISOString(), endsAt: new Date(endsMs).toISOString(), setBy: by.name, setByRole: by.role, endedAt: null };
    blocks.push(b); return b;
  };
  mkBlock(2, 'rounds', Date.now() + 20 * 60000, Date.now() + 50 * 60000, { name: 'Dr. Vikram Nair', role: 'doctor' }, 'Ward rounds');
  const liveBlocks = (doctorId) => blocks.filter((b) => b.doctorId === doctorId && !b.endedAt && +new Date(b.endsAt) > Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const activeBlockOf = (doctorId) => liveBlocks(doctorId).find((b) => +new Date(b.startsAt) <= Date.now());
  const shapeB = (b) => ({ id: b.id, doctorId: b.doctorId, reason: b.reason, note: b.note, startsAt: b.startsAt, endsAt: b.endsAt, setBy: b.setBy, setByRole: b.setByRole });
  const manages = (u, doctorId) => (u.doctorIds ?? []).includes(doctorId);

  const hub = new Hub();
  const avg = new Map(doctors.map((d) => [d.id, d.avgConsultMin]));
  const log = (user, action, patientId = null) => audit.unshift({ at: new Date().toISOString(), actorRole: user?.role ?? 'anonymous', actor: user?.name ?? 'System', action, patientId });

  // ---------- authz helpers ----------
  // Data here lives in memory, so after a restart (or a reload of the hosted demo) a browser can still hold a sign-in for a
  // patient who no longer exists - or whose number now belongs to someone else. Such a session is over.
  const authed = (ctx) => {
    const u = ctx.user;
    if (!u || (u.role === 'patient' && !patients.some((p) => p.id === u.sub && p.name === u.name))) throw fail('UNAUTHENTICATED', 'Please sign in again.');
    return u;
  };
  const need = (ctx, ...roles) => { const u = authed(ctx); if (!roles.includes(u.role)) throw fail('FORBIDDEN', 'You do not have permission to do that.'); return u; };
  const own = (ctx, patientId) => {
    const u = authed(ctx);
    if (u.role === 'patient' ? u.sub !== patientId : !isStaff(u)) throw fail('FORBIDDEN', 'You do not have permission to do that.');
    return u;
  };
  const read = (ctx, patientId, action) => { const u = own(ctx, patientId); if (isStaff(u)) log(u, action, patientId); };

  // ---------- queue ----------
  function queueView(doctorId, viewer) {
    const doc = doctors.find((d) => d.id === doctorId);
    if (!doc) throw fail('BAD_REQUEST', 'doctor not found');
    const cur = tokens.find((t) => t.doctorId === doctorId && t.status === 'in_consult');
    const elapsed = cur ? (Date.now() - cur.startedAt) / 60000 : null;
    const live = liveBlocks(doctorId);
    const activeNow = live.find((b) => +new Date(b.startsAt) <= Date.now()) || null;
    const waiting = tokens.filter((t) => t.doctorId === doctorId && t.status === 'waiting')
      .sort(byUrgency)
      .map((t, i) => {
        const etaMinutes = adjustForBlocks(estimateWaitMinutes({ ahead: i, avgMin: avg.get(doctorId), currentElapsedMin: elapsed }), live);
        const full = patients.find((p) => p.id === t.patientId).name;
        const name = viewer?.role === 'patient' && viewer.sub !== t.patientId ? maskName(full) : full;
        // the medical reason: the patient themself, and the clinicians responsible for this queue
        const hide = !!viewer && (viewer.role === 'patient' ? viewer.sub !== t.patientId : !manages(viewer, doctorId));
        return {
          tokenId: t.id, number: t.number, patientId: t.patientId, patientName: name, priority: t.priority,
          emergencyReason: hide ? null : t.emergencyReason, triageLevel: hide ? null : t.triageLevel, triageStatus: hide ? null : t.triageStatus,
          ahead: i, etaMinutes, leaveInMinutes: leaveInMinutes(etaMinutes),
        };
      });
    return {
      doctor: doc, avgConsultMin: avg.get(doctorId), nowServing: cur ? { tokenId: cur.id, number: cur.number } : null, waiting,
      availability: { state: activeNow ? 'unavailable' : 'available', current: activeNow ? shapeB(activeNow) : null, upcoming: live.filter((b) => b !== activeNow).map(shapeB) },
      generatedAt: new Date().toISOString(),
    };
  }
  // Equivalent of: Postgres change -> Debezium -> Kafka -> stream-processor -> notifications -> BFF -> WebSocket
  function emitQueueEvents(doctorId, justStarted) {
    const q = queueView(doctorId, null);
    hub.dispatch({ type: 'QUEUE_BOARD', doctorId, nowServing: q.nowServing, waitingCount: q.waiting.length });
    if (justStarted) hub.dispatch({ type: 'YOUR_TURN', patientId: justStarted.patientId, tokenId: justStarted.id, number: justStarted.number, doctorName: q.doctor.name, room: q.doctor.room, message: `It's your turn! Please go to ${q.doctor.room} (${q.doctor.name}).` });
    q.waiting.forEach((e) => hub.dispatch(queueNotification(e, q.doctor.name)));
  }
  /** Equivalent of: Postgres change -> Debezium -> Kafka -> stream-processor -> notifications for every waiting patient. */
  function announce(kind, block) {
    const q = queueView(block.doctorId, null);
    hub.dispatch({ type: 'QUEUE_BOARD', doctorId: block.doctorId, nowServing: q.nowServing, waitingCount: q.waiting.length, availability: q.availability.state });
    q.waiting.forEach((e) => hub.dispatch(availabilityNotification(kind, block, q.doctor.name, e)));
  }
  // A break that begins or runs out on its own causes no write, so check on a timer (core-api /availability/due in the real stack).
  const notified = new Set();
  setInterval(() => {
    for (const b of blocks) {
      if (b.endedAt) continue;
      const s = +new Date(b.startsAt); const e = +new Date(b.endsAt); const now = Date.now();
      if (s <= now && now < e && !notified.has(`s${b.id}`)) { notified.add(`s${b.id}`); announce('STARTED', b); }
      if (e <= now && now - e < 900_000 && !notified.has(`e${b.id}`)) { notified.add(`e${b.id}`); announce('ENDED', b); }
    }
  }, 10_000);
  const myToken = (t) => { const d = doctors.find((x) => x.id === t.doctorId); return { tokenId: t.id, number: t.number, status: t.status, doctorId: t.doctorId, doctorName: d.name, room: d.room, emergencyReason: t.emergencyReason, triageStatus: t.triageStatus }; };
  const withAlerts = (r) => ({ ...r, hasAlerts: r.values.some((v) => v.status === 'high' || v.status === 'low') });
  const today = () => new Date().toISOString().slice(0, 10);
  const summary = (p) => ({ id: p.id, name: p.name, age: p.age, cardNumber: p.cardNumber });

  // ---------- login with lockout ----------
  const fails = new Map();
  function login({ type, id, secret }) {
    const key = `${type}:${String(id).toLowerCase()}`;
    const f = fails.get(key);
    if (f && f.n >= 5 && Date.now() < f.until) throw fail('TOO_MANY_ATTEMPTS', 'Too many failed attempts. Try again in 15 minutes.');
    let user = null;
    if (type === 'patient') {
      const p = patients.find((x) => x.cardNumber === String(id).trim().toUpperCase());
      if (verifySecret(secret, p?.pinHash) && p) user = { sub: p.id, role: 'patient', name: p.name };
    } else if (type === 'staff') {
      const s = staff.find((x) => x.code === String(id).trim().toLowerCase());
      if (verifySecret(secret, s?.passwordHash) && s) user = { sub: s.id, role: s.role, name: s.name, doctorId: s.doctorId, doctorIds: s.doctorIds };
    }
    if (!user) {
      const n = (f?.n ?? 0) + 1; fails.set(key, { n, until: Date.now() + 900_000 });
      log(null, 'LOGIN_FAILED');
      throw fail('UNAUTHENTICATED', 'Invalid ID or secret.');
    }
    fails.delete(key);
    log(user, 'LOGIN_OK', user.role === 'patient' ? user.sub : null);
    return { token: signToken(user, { expiresInSec: TTL }), expiresAt: new Date(Date.now() + TTL * 1000).toISOString(), user: { id: user.sub, role: user.role, name: user.name, doctorId: user.doctorId ?? null, doctorIds: user.doctorIds ?? [] } };
  }

  const NOT_YOURS = 'You can only manage your own queue (or a doctor you are assigned to).';
  const owns = (u, doctorId) => { if (!manages(u, doctorId)) throw fail('FORBIDDEN', NOT_YOURS); };

  const resolvers = {
    Query: {
      me: (_p, _a, c) => { const u = authed(c); return { id: u.sub, role: u.role, name: u.name, doctorId: u.doctorId ?? null, doctorIds: u.doctorIds ?? [] }; },
      doctors: (_p, _a, c) => { authed(c); return doctors; },
      queue: (_p, { doctorId }, c) => queueView(doctorId, authed(c)),
      searchPatients: (_p, { q }, c) => {
        const u = need(c, 'doctor', 'nurse'); log(u, 'SEARCH_PATIENTS');
        const s = (q || '').toLowerCase();
        return patients.filter((p) => !s || p.name.toLowerCase().includes(s) || p.cardNumber.toLowerCase().includes(s)).map(summary);
      },
      patient: (_p, { id }, c) => { read(c, id, 'VIEW_PROFILE'); return summary(patients.find((p) => p.id === id)); },
      myTokens: (_p, { patientId }, c) => { own(c, patientId); return tokens.filter((t) => t.patientId === patientId && ['waiting', 'in_consult'].includes(t.status)).map(myToken); },
      appointments: (_p, { patientId }, c) => { read(c, patientId, 'VIEW_APPOINTMENTS'); return appointments.filter((a) => a.patientId === patientId); },
      prescriptions: (_p, { patientId }, c) => {
        read(c, patientId, 'VIEW_PRESCRIPTIONS');
        return rx.filter((r) => r.patientId === patientId).map((r) => {
          const perDay = [r.morning, r.afternoon, r.night].filter(Boolean).length || 1; const daysLeft = Math.floor(r.pillsRemaining / perDay);
          return { ...r, doctorName: doctors.find((d) => d.id === r.doctorId).name, daysLeft, refillAlert: daysLeft <= 5 };
        });
      },
      todaysCheckins: (_p, { patientId }, c) => { own(c, patientId); return checkins.filter((x) => x.patientId === patientId && x.date === today()); },
      labReports: (_p, { patientId }, c) => { read(c, patientId, 'VIEW_LABS'); return labs.filter((l) => l.patientId === patientId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(withAlerts); },
      vitals: (_p, { patientId }, c) => { read(c, patientId, 'VIEW_VITALS'); return vitals.filter((v) => v.patientId === patientId).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)); },
      visitNotes: (_p, { patientId }, c) => { read(c, patientId, 'VIEW_NOTES'); return notes.filter((n) => n.patientId === patientId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
      accessLog: (_p, { patientId }, c) => {
        const u = own(c, patientId); if (u.role === 'nurse') throw fail('FORBIDDEN', 'You do not have permission to do that.');
        return audit.filter((a) => a.patientId === patientId && ['doctor', 'nurse'].includes(a.actorRole)).slice(0, 25).map((a) => ({ at: a.at, actor: a.actor, role: a.actorRole, action: a.action }));
      },
    },
    Mutation: {
      login: (_p, args) => login(args),
      takeToken: (_p, { doctorId, patientId, priority, emergencyReason }, c) => {
        const u = authed(c);
        let pid = patientId;
        if (u.role === 'patient') { if (patientId && patientId !== u.sub) throw fail('FORBIDDEN', 'You do not have permission to do that.'); pid = u.sub; } else { need(c, 'nurse'); owns(u, doctorId); }
        if (!patients.some((p) => p.id === pid)) throw fail('BAD_REQUEST', 'Unknown patient');
        if (tokens.some((t) => t.doctorId === doctorId && t.patientId === pid && ['waiting', 'in_consult'].includes(t.status))) throw fail('BAD_REQUEST', 'already in queue');
        const em = checkEmergency(emergencyReason); if (em.error) throw fail('BAD_REQUEST', em.error);
        if (em.value && !isStaff(u)) {
          const midnight = new Date().setHours(0, 0, 0, 0);
          if (tokens.filter((x) => x.patientId === pid && x.emergencyReason && x.createdAt >= midnight).length >= MAX_EMERGENCIES_PER_DAY) throw fail('TOO_MANY_ATTEMPTS', 'Emergency requests are limited to 2 per day. Please speak to the front desk.');
        }
        const prio = isStaff(u) ? (!!priority || !!em.value) : !!em.value;
        const t = addToken(doctorId, pid, 'waiting', prio, em.value, em.value ? (isStaff(u) ? 'confirmed' : 'pending') : 'none');
        if (isStaff(u)) log(u, 'REGISTER_WALKIN', pid);
        if (em.value) log(u, 'EMERGENCY_REQUEST', pid);
        emitQueueEvents(doctorId);
        if (em.value) {
          const q = queueView(doctorId, null); const who = patients.find((p) => p.id === pid);
          hub.dispatch(emergencyAlert({ reason: em.value.reason, level: em.value.level, number: t.number, tokenId: t.id, doctorId, doctorName: q.doctor.name, patientName: who.name }));
          if (t.triageStatus === 'pending') hub.dispatch(emergencyRegistered(pid, em.value.level));
        }
        return myToken(t);
      },
      advanceQueue: (_p, { doctorId }, c) => {
        owns(need(c, 'doctor', 'nurse'), doctorId);
        if (activeBlockOf(doctorId)) throw fail('BAD_REQUEST', 'The doctor is marked unavailable. End the break first, or wait until they are back.');
        const cur = tokens.find((t) => t.doctorId === doctorId && t.status === 'in_consult');
        if (cur) { cur.status = 'done'; avg.set(doctorId, nextAverage(avg.get(doctorId), Math.max(1, (Date.now() - cur.startedAt) / 60000))); }
        const next = tokens.filter((t) => t.doctorId === doctorId && t.status === 'waiting').sort(byUrgency)[0];
        if (next) { next.status = 'in_consult'; next.startedAt = Date.now(); }
        emitQueueEvents(doctorId, next); return next ? { tokenId: next.id, number: next.number } : null;
      },
      reviewEmergency: (_p, { tokenId, confirm }, c) => {
        const u = need(c, 'doctor', 'nurse');
        const t = tokens.find((x) => x.id === tokenId && x.status === 'waiting' && x.emergencyReason);
        if (!t) throw fail('BAD_REQUEST', 'No waiting emergency request with that id.');
        owns(u, t.doctorId);
        t.triageStatus = confirm ? 'confirmed' : 'downgraded'; t.priority = !!confirm;
        if (!confirm) t.triageLevel = null; // back in the regular queue: no longer ranked by severity
        log(u, confirm ? 'TRIAGE_CONFIRMED' : 'TRIAGE_DOWNGRADED', t.patientId);
        hub.dispatch(triageUpdate(t.patientId, t.triageStatus)); emitQueueEvents(t.doctorId); return true;
      },
      markNoShow: (_p, { tokenId }, c) => { const u = need(c, 'doctor', 'nurse'); const t = tokens.find((x) => x.id === tokenId && x.status === 'waiting'); if (!t) return false; owns(u, t.doctorId); t.status = 'no_show'; emitQueueEvents(t.doctorId); return true; },
      bookAppointment: (_p, { patientId, doctorId, slotStart, reason }, c) => {
        const u = authed(c); const pid = u.role === 'patient' ? u.sub : patientId;
        if (u.role === 'patient' && patientId && patientId !== u.sub) throw fail('FORBIDDEN', 'You do not have permission to do that.');
        if (Number.isNaN(Date.parse(slotStart))) throw fail('BAD_REQUEST', 'Invalid time');
        if (isStaff(u) && !manages(u, doctorId)) throw fail('FORBIDDEN', NOT_YOURS);
        const d = doctors.find((x) => x.id === doctorId);
        const a = { id: appointments.length + 1, patientId: pid, slotStart, reason, status: 'booked', doctorName: d.name, specialty: d.specialty };
        appointments.push(a); if (isStaff(u)) log(u, 'BOOK_APPOINTMENT', pid); return a;
      },
      checkInMedication: (_p, { prescriptionId, slot, taken }, c) => {
        const u = need(c, 'patient');
        if (!['morning', 'afternoon', 'night'].includes(slot)) throw fail('BAD_REQUEST', 'bad slot');
        const x = checkins.find((k) => k.patientId === u.sub && k.prescriptionId === prescriptionId && k.slot === slot && k.date === today());
        if (x) x.taken = taken; else checkins.push({ patientId: u.sub, prescriptionId, slot, taken, date: today() });
        return true;
      },
      uploadLabReport: (_p, { patientId, testName, values }, c) => {
        const u = need(c, 'doctor', 'nurse');
        if (!testName.trim() || testName.length > 80 || values.length > 30) throw fail('BAD_REQUEST', 'Invalid report');
        const r = mkLab(patientId, testName, values.map((v) => [v.name, v.value])); log(u, 'UPLOAD_LAB', patientId);
        hub.dispatch(labNotification({ patientId, reportId: r.id, testName, outOfRange: r.values.filter((v) => v.status === 'high' || v.status === 'low').map((v) => v.name) }));
        return withAlerts(r);
      },
      registerPatient: (_p, args, c) => {
        const u = need(c, 'nurse'); const v = checkNewPatient(args); if (v.error) throw fail('BAD_REQUEST', v.error);
        const { name, age, phone } = v.value;
        const dup = phone && patients.find((p) => p.phone === phone && p.name.toLowerCase() === name.toLowerCase());
        if (dup) throw fail('CONFLICT', `This patient is already registered with card ${dup.cardNumber}.`);
        const id = patients.length + 1;
        const pin = randomPin();
        const p = { id, name, age, phone, cardNumber: `CQ-${1000 + id}`, pinHash: hashSecret(pin) };
        patients.push(p); log(u, 'REGISTER_PATIENT', id);
        return { patient: summary(p), pin };
      },
      resetPatientPin: (_p, { patientId }, c) => {
        const u = need(c, 'nurse');
        const p = patients.find((x) => x.id === patientId);
        if (!p) throw fail('BAD_REQUEST', 'Unknown patient');
        const pin = randomPin();
        p.pinHash = hashSecret(pin); fails.delete(`patient:${p.cardNumber.toLowerCase()}`); log(u, 'RESET_PIN', p.id);
        return { patient: summary(p), pin };
      },
      recordVitals: (_p, { patientId, input }, c) => {
        const u = need(c, 'doctor', 'nurse'); const v = checkVitals(input); if (v.error) throw fail('BAD_REQUEST', v.error);
        vitals.push({ id: vitals.length + 1, patientId, recordedBy: u.name, recordedAt: new Date().toISOString(), ...v.value }); log(u, 'RECORD_VITALS', patientId); return true;
      },
      addVisitNote: (_p, { patientId, note }, c) => {
        const u = need(c, 'doctor'); const v = checkNote({ note }); if (v.error) throw fail('BAD_REQUEST', v.error);
        notes.push({ id: notes.length + 1, patientId, author: u.name, note: v.value, createdAt: new Date().toISOString() }); log(u, 'ADD_VISIT_NOTE', patientId); return true;
      },
      setAvailability: (_p, { doctorId, reason, minutes, startsAt, note }, c) => {
        const u = need(c, 'doctor', 'nurse');
        if (!manages(u, doctorId)) throw fail('FORBIDDEN', 'You are not assigned to this doctor.');
        const v = checkAvailability({ reason, minutes, startsAt, note }); if (v.error) throw fail('BAD_REQUEST', v.error);
        const { startsAt: s, endsAt: e } = v.value;
        if (liveBlocks(doctorId).some((b) => +new Date(b.endsAt) > +s && +new Date(b.startsAt) < +e)) throw fail('BAD_REQUEST', 'That overlaps an existing break. Extend or end it instead.');
        const b = mkBlock(doctorId, reason, +s, +e, u, v.value.note);
        const immediate = +s <= Date.now() + 5000;
        if (immediate) notified.add(`s${b.id}`);
        log(u, 'SET_AVAILABILITY'); announce(immediate ? 'STARTED' : 'SCHEDULED', b); return shapeB(b);
      },
      extendAvailability: (_p, { id, addMinutes }, c) => {
        const u = need(c, 'doctor', 'nurse'); const b = blocks.find((x) => x.id === id);
        if (!b) throw fail('BAD_REQUEST', 'not found');
        if (!manages(u, b.doctorId)) throw fail('FORBIDDEN', 'You are not assigned to this doctor.');
        if (b.endedAt || +new Date(b.endsAt) <= Date.now()) throw fail('BAD_REQUEST', 'That break has already finished.');
        const m = checkExtend({ addMinutes }); if (m.error) throw fail('BAD_REQUEST', m.error);
        const newEnd = +new Date(b.endsAt) + m.value * 60000;
        if (liveBlocks(b.doctorId).some((x) => x.id !== b.id && +new Date(x.startsAt) < newEnd && +new Date(x.endsAt) > +new Date(b.endsAt))) throw fail('BAD_REQUEST', 'Extending would overlap the next scheduled break.');
        b.endsAt = new Date(newEnd).toISOString(); b.setBy = u.name; b.setByRole = u.role;
        log(u, 'EXTEND_AVAILABILITY'); announce('CHANGED', b); return shapeB(b);
      },
      endAvailability: (_p, { id }, c) => {
        const u = need(c, 'doctor', 'nurse'); const b = blocks.find((x) => x.id === id);
        if (!b) throw fail('BAD_REQUEST', 'not found');
        if (!manages(u, b.doctorId)) throw fail('FORBIDDEN', 'You are not assigned to this doctor.');
        if (b.endedAt || +new Date(b.endsAt) <= Date.now()) throw fail('BAD_REQUEST', 'That break has already finished.');
        const wasLive = +new Date(b.startsAt) <= Date.now();
        b.endedAt = new Date().toISOString(); b.setBy = u.name; b.setByRole = u.role; notified.add(`e${b.id}`);
        log(u, 'END_AVAILABILITY'); if (wasLive) announce('ENDED', b); else emitQueueEvents(b.doctorId);
        return true;
      },
      addPrescription: (_p, { patientId, input }, c) => {
        const u = need(c, 'doctor'); const v = checkPrescription(input); if (v.error) throw fail('BAD_REQUEST', v.error);
        rx.push({ id: rx.length + 1, patientId, doctorId: u.doctorId, medicine: v.value.medicine, dosage: v.value.dosage, morning: v.value.morning, afternoon: v.value.afternoon, night: v.value.night, withFood: v.value.withFood, pillsRemaining: v.value.pills });
        log(u, 'ADD_PRESCRIPTION', patientId); return true;
      },
    },
  };

  return { resolvers, hub };
}
