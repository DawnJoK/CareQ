import { randomInt } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import pg from 'pg';
import {
  promClient as client, createLogger, initMetrics, httpMetrics, metricsHandler, createRedis, cacheAside, withRetry,
  authenticate, requireRole, ownerOrStaff, isStaff, signToken, hashSecret, verifySecret, usingDefaultSecret,
  DEMO_PATIENTS, DEMO_STAFF,
} from '@careq/common';
import { estimateWaitMinutes, leaveInMinutes, adjustForBlocks } from './estimate.js';
import { checkVitals, checkNote, checkPrescription, maskName, checkAvailability, checkExtend, checkEmergency, checkNewPatient, MAX_EMERGENCIES_PER_DAY } from './validate.js';

const log = createLogger('core-api');
initMetrics('core-api');
const PORT = Number(process.env.PORT || 3001);
const TOKEN_TTL_SEC = Number(process.env.TOKEN_TTL_SEC || 3600);
const MAX_FAILS = 5;
const LOCK_SEC = 900;

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://careq:careq_dev_pw@localhost:5432/careq',
  max: 10,
});
const redis = createRedis();

const tokensCreated = new client.Counter({ name: 'tokens_created_total', help: 'Queue tokens issued' });
const tokensAdvanced = new client.Counter({ name: 'tokens_advanced_total', help: 'Queue advances by staff' });
const logins = new client.Counter({ name: 'auth_logins_total', help: 'Login attempts', labelNames: ['type', 'result'] });
const denied = new client.Counter({ name: 'auth_denied_total', help: 'Requests rejected by authn/authz', labelNames: ['status'] });

if (usingDefaultSecret()) log.warn('JWT_SECRET is the built-in development value. Set a strong secret before any real deployment.');

/** Append-only audit trail. Never throws into the request path. */
async function audit(actor, action, patientId = null, detail = null) {
  try {
    await pool.query(
      'INSERT INTO audit_log (actor_role, actor_id, actor_name, action, patient_id, detail) VALUES ($1,$2,$3,$4,$5,$6)',
      [actor?.role ?? 'anonymous', actor?.sub ?? null, actor?.name ?? null, action, patientId, detail ? JSON.stringify(detail) : null],
    );
  } catch (err) { log.error({ err: err.message }, 'audit write failed'); }
}
const auditStaffRead = (req, action) => (isStaff(req.user) ? audit(req.user, action, Number(req.params.id)) : null);

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(httpMetrics());
// Generous ceiling (all app traffic arrives from the BFF's address); stops a runaway or hostile caller.
app.use(rateLimit({ windowMs: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MIN || 6000), standardHeaders: true, legacyHeaders: false, skip: (r) => r.path === '/metrics' || r.path === '/health' }));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/metrics', metricsHandler);

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

// ================= Authentication =================
// Patients sign in with card number + card PIN; clinicians with staff ID + password.
app.post('/auth/login', wrap(async (req, res) => {
  const { type, id, secret } = req.body || {};
  if (!['patient', 'staff'].includes(type) || typeof id !== 'string' || typeof secret !== 'string' || !id || !secret || id.length > 64 || secret.length > 128) {
    return res.status(400).json({ error: 'Enter your ID and secret.' });
  }
  const key = `login:fail:${type}:${id.toLowerCase()}`;
  if (Number((await redis.get(key).catch(() => 0)) || 0) >= MAX_FAILS) {
    logins.inc({ type, result: 'locked' });
    await audit(null, 'LOGIN_LOCKED', null, { type });
    return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
  }
  let user = null;
  if (type === 'patient') {
    const row = (await pool.query('SELECT id, name, pin_hash FROM patients WHERE card_number = $1', [id.trim().toUpperCase()])).rows[0];
    if (verifySecret(secret, row?.pin_hash) && row) user = { sub: row.id, role: 'patient', name: row.name };
  } else {
    const row = (await pool.query('SELECT id, name, role, doctor_id, password_hash FROM staff WHERE staff_code = $1', [id.trim().toLowerCase()])).rows[0];
    if (verifySecret(secret, row?.password_hash) && row) {
      // doctors manage themselves; nurses manage the doctors they are assigned to
      const assigned = (await pool.query('SELECT doctor_id FROM staff_doctors WHERE staff_id = $1', [row.id])).rows.map((r) => r.doctor_id);
      const doctorIds = row.role === 'doctor' && row.doctor_id ? [row.doctor_id] : assigned;
      user = { sub: row.id, role: row.role, name: row.name, doctorId: row.doctor_id, doctorIds };
    }
  }
  if (!user) {
    await redis.multi().incr(key).expire(key, LOCK_SEC).exec().catch(() => {});
    logins.inc({ type, result: 'failed' });
    await audit(null, 'LOGIN_FAILED', null, { type });
    return res.status(401).json({ error: 'Invalid ID or secret.' }); // deliberately identical for unknown ID / wrong secret
  }
  await redis.del(key).catch(() => {});
  logins.inc({ type, result: 'ok' });
  await audit(user, 'LOGIN_OK', user.role === 'patient' ? user.sub : null);
  const token = signToken(user, { expiresInSec: TOKEN_TTL_SEC });
  res.json({ token, expiresAt: new Date(Date.now() + TOKEN_TTL_SEC * 1000).toISOString(), user: { id: user.sub, role: user.role, name: user.name, doctorId: user.doctorId ?? null, doctorIds: user.doctorIds ?? [] } });
}));

app.use(authenticate({ publicPaths: [] }));
app.use((req, res, next) => { res.on('finish', () => { if (res.statusCode === 401 || res.statusCode === 403) denied.inc({ status: String(res.statusCode) }); }); next(); });

app.get('/me', (req, res) => res.json({ id: req.user.sub, role: req.user.role, name: req.user.name, doctorId: req.user.doctorId ?? null, doctorIds: req.user.doctorIds ?? [] }));

// ================= Doctors + live queue =================
app.get('/doctors', wrap(async (_req, res) => {
  const data = await cacheAside(redis, 'cache:doctors', 60, async () =>
    (await pool.query('SELECT id, name, specialty, room, avg_consult_min AS "avgConsultMin" FROM doctors ORDER BY id')).rows);
  res.json(data);
}));

// ---------- doctor availability (rounds, meals, emergencies...) ----------
const manages = (user, doctorId) => (user.doctorIds ?? []).includes(Number(doctorId));
const shapeBlock = (r) => ({
  id: r.id, doctorId: r.doctor_id, reason: r.reason, note: r.note, startsAt: new Date(r.starts_at).toISOString(),
  endsAt: new Date(r.ends_at).toISOString(), setBy: r.set_by_name, setByRole: r.set_by_role,
});
async function loadBlocks(doctorId) {
  const { rows } = await pool.query(
    `SELECT * FROM doctor_unavailability WHERE doctor_id=$1 AND ended_at IS NULL AND ends_at > now() AND starts_at < now() + interval '12 hours' ORDER BY starts_at`, [doctorId]);
  return rows.map(shapeBlock);
}
const activeBlock = async (doctorId) =>
  (await pool.query(`SELECT 1 FROM doctor_unavailability WHERE doctor_id=$1 AND ended_at IS NULL AND starts_at <= now() AND ends_at > now()`, [doctorId])).rowCount > 0;
const bustQueue = (doctorId) => redis.del(`cache:queue:${doctorId}`).catch(() => {});

async function loadQueue(doctorId) {
  const doc = (await pool.query('SELECT id, name, specialty, room, avg_consult_min FROM doctors WHERE id=$1', [doctorId])).rows[0];
  if (!doc) return null;
  const emaRaw = await redis.get(`avg:${doctorId}`).catch(() => null);
  const avgMin = emaRaw ? Number(emaRaw) : doc.avg_consult_min;

  const rows = (await pool.query(
    `SELECT t.id, t.number, t.status, t.priority, t.emergency_reason, t.triage_level, t.triage_status, t.started_at, t.patient_id, p.name AS patient_name
       FROM tokens t JOIN patients p ON p.id = t.patient_id
      WHERE t.doctor_id=$1 AND t.created_at >= date_trunc('day', now()) AND t.status IN ('waiting','in_consult')
      ORDER BY (t.status='in_consult') DESC, t.priority DESC, t.triage_level ASC NULLS LAST, t.number ASC`, [doctorId])).rows;

  const blocks = await loadBlocks(doctorId);
  const nowMs = Date.now();
  const activeNow = blocks.find((b) => +new Date(b.startsAt) <= nowMs && +new Date(b.endsAt) > nowMs) || null;
  const current = rows.find((r) => r.status === 'in_consult') || null;
  const elapsed = current ? (Date.now() - new Date(current.started_at).getTime()) / 60000 : null;
  const waiting = rows.filter((r) => r.status === 'waiting').map((r, i) => {
    const etaMinutes = adjustForBlocks(estimateWaitMinutes({ ahead: i, avgMin, currentElapsedMin: elapsed }), blocks, nowMs);
    return {
      tokenId: r.id, number: r.number, patientId: r.patient_id, patientName: r.patient_name,
      priority: r.priority, emergencyReason: r.emergency_reason, triageLevel: r.triage_level, triageStatus: r.triage_status,
      ahead: i, etaMinutes, leaveInMinutes: leaveInMinutes(etaMinutes),
    };
  });
  return {
    doctor: { id: doc.id, name: doc.name, specialty: doc.specialty, room: doc.room },
    avgConsultMin: avgMin,
    nowServing: current ? { tokenId: current.id, number: current.number } : null,
    waiting,
    availability: { state: activeNow ? 'unavailable' : 'available', current: activeNow, upcoming: blocks.filter((b) => b !== activeNow) },
    generatedAt: new Date().toISOString(),
  };
}

app.get('/queue/:doctorId', wrap(async (req, res) => {
  const id = Number(req.params.doctorId);
  const data = await cacheAside(redis, `cache:queue:${id}`, 15, () => loadQueue(id), { bypass: req.query.nocache === '1' });
  if (!data) return res.status(404).json({ error: 'doctor not found' });
  if (isStaff(req.user) && !manages(req.user, id)) {
    return res.json({ ...data, waiting: data.waiting.map((w) => ({ ...w, emergencyReason: null, triageLevel: null, triageStatus: null })) });
  }
  // Patients see other people only as "Sara T." - full identity is clinician-only.
  if (req.user.role === 'patient') {
    // Other patients see only "Priority" - never the medical reason.
    return res.json({ ...data, waiting: data.waiting.map((w) => (w.patientId === req.user.sub ? w : { ...w, patientName: maskName(w.patientName), emergencyReason: null, triageLevel: null, triageStatus: null })) });
  }
  res.json(data);
}));

// ================= Tokens =================
app.post('/tokens', wrap(async (req, res) => {
  const { doctorId, priority = false } = req.body || {};
  let patientId = req.body?.patientId;
  if (req.user.role === 'patient') {
    if (patientId && Number(patientId) !== req.user.sub) return res.status(403).json({ error: 'forbidden' });
    patientId = req.user.sub;
  } else if (req.user.role !== 'nurse') return res.status(403).json({ error: 'Walk-in patients are registered by a nurse.' });
  else if (!manages(req.user, doctorId)) return res.status(403).json({ error: 'You can only manage your own queue (or a doctor you are assigned to).' });
  if (!doctorId || !patientId) return res.status(400).json({ error: 'doctorId and patientId required' });
  const em = checkEmergency(req.body?.emergencyReason);
  if (em.error) return res.status(400).json({ error: em.error });
  const emergency = em.value;
  // A sign-in can outlive its patient record (for example after the database is recreated).
  if (!(await pool.query('SELECT 1 FROM patients WHERE id=$1', [patientId])).rowCount) {
    return isStaff(req.user) ? res.status(400).json({ error: 'Unknown patient' }) : res.status(401).json({ error: 'Please sign in again.' });
  }
  // Staff can fast-track anyone; a patient only gets priority through a listed emergency reason (which staff then review).
  const makePriority = isStaff(req.user) ? (!!priority || !!emergency) : !!emergency;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [doctorId]);
    const dup = await c.query(
      `SELECT id FROM tokens WHERE doctor_id=$1 AND patient_id=$2 AND status IN ('waiting','in_consult')
        AND created_at >= date_trunc('day', now())`, [doctorId, patientId]);
    if (dup.rowCount) { await c.query('ROLLBACK'); return res.status(409).json({ error: 'already in queue', tokenId: dup.rows[0].id }); }
    if (emergency && !isStaff(req.user)) {
      const used = Number((await c.query(`SELECT count(*) FROM tokens WHERE patient_id=$1 AND emergency_reason IS NOT NULL AND created_at >= date_trunc('day', now())`, [patientId])).rows[0].count);
      if (used >= MAX_EMERGENCIES_PER_DAY) { await c.query('ROLLBACK'); return res.status(429).json({ error: 'Emergency requests are limited to 2 per day. Please speak to the front desk.' }); }
    }
    const { rows } = await c.query(
      `INSERT INTO tokens (doctor_id, patient_id, priority, emergency_reason, triage_level, triage_status, number)
       VALUES ($1,$2,$3,$4,$5,$6,(SELECT COALESCE(MAX(number),0)+1 FROM tokens WHERE doctor_id=$1 AND created_at >= date_trunc('day', now())))
       RETURNING id, number, status`,
      [doctorId, patientId, makePriority, emergency?.reason ?? null, emergency?.level ?? null, emergency ? (isStaff(req.user) ? 'confirmed' : 'pending') : 'none']);
    await c.query('COMMIT');
    await bustQueue(doctorId);
    tokensCreated.inc();
    log.info({ tokenId: rows[0].id, doctorId }, 'token issued');
    if (isStaff(req.user)) await audit(req.user, 'REGISTER_WALKIN', Number(patientId), { doctorId });
    if (emergency) await audit(req.user, 'EMERGENCY_REQUEST', Number(patientId), { doctorId, reason: emergency.reason, level: emergency.level });
    res.status(201).json(rows[0]);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}));

app.post('/doctors/:id/next', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const doctorId = Number(req.params.id);
  if (!manages(req.user, doctorId)) return res.status(403).json({ error: 'You can only manage your own queue (or a doctor you are assigned to).' });
  if (await activeBlock(doctorId)) return res.status(409).json({ error: 'The doctor is marked unavailable. End the break first, or wait until they are back.' });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [doctorId]);
    await c.query(`UPDATE tokens SET status='done', ended_at=now() WHERE doctor_id=$1 AND status='in_consult'`, [doctorId]);
    const next = (await c.query(
      `UPDATE tokens SET status='in_consult', started_at=now()
        WHERE id = (SELECT id FROM tokens WHERE doctor_id=$1 AND status='waiting' AND created_at >= date_trunc('day', now())
                    ORDER BY priority DESC, triage_level ASC NULLS LAST, number ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, number, patient_id`, [doctorId])).rows[0] || null;
    await c.query('COMMIT');
    await bustQueue(doctorId);
    tokensAdvanced.inc();
    res.json({ nowServing: next });
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}));

/** Queue actions belong to that doctor and their assigned nurses, not to any clinician. */
async function mayManageToken(req, res) {
  const row = (await pool.query('SELECT doctor_id FROM tokens WHERE id=$1', [req.params.id])).rows[0];
  if (!row) { res.status(404).json({ error: 'not found' }); return false; }
  if (!manages(req.user, row.doctor_id)) { res.status(403).json({ error: 'You can only manage your own queue (or a doctor you are assigned to).' }); return false; }
  return true;
}

app.post('/tokens/:id/no-show', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  if (!(await mayManageToken(req, res))) return;
  const { rows, rowCount } = await pool.query(`UPDATE tokens SET status='no_show', ended_at=now() WHERE id=$1 AND status='waiting' RETURNING doctor_id`, [req.params.id]);
  if (rows[0]) await bustQueue(rows[0].doctor_id);
  res.status(rowCount ? 200 : 404).json({ ok: !!rowCount });
}));

// ================= Patients (clinician search, own summary) =================
// Staff review of an emergency request: keep the priority (confirm) or move the patient to the regular queue (downgrade).
app.post('/tokens/:id/triage', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  if (!(await mayManageToken(req, res))) return;
  const confirm = req.body?.confirm === true;
  const { rows } = await pool.query(
    `UPDATE tokens SET triage_status = $2, priority = $3, triage_level = CASE WHEN $3 THEN triage_level ELSE NULL END
      WHERE id=$1 AND status='waiting' AND emergency_reason IS NOT NULL RETURNING doctor_id, patient_id`,
    [req.params.id, confirm ? 'confirmed' : 'downgraded', confirm]);
  if (!rows[0]) return res.status(404).json({ error: 'No waiting emergency request with that id.' });
  await bustQueue(rows[0].doctor_id);
  await audit(req.user, confirm ? 'TRIAGE_CONFIRMED' : 'TRIAGE_DOWNGRADED', rows[0].patient_id, { tokenId: Number(req.params.id) });
  res.json({ ok: true });
}));

app.get('/patients', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  const { rows } = await pool.query(
    `SELECT id, name, age, card_number AS "cardNumber" FROM patients
      WHERE $1 = '' OR name ILIKE '%' || $1 || '%' OR card_number ILIKE '%' || $1 || '%' ORDER BY name LIMIT 20`, [q]);
  await audit(req.user, 'SEARCH_PATIENTS', null, { q });
  res.json(rows);
}));

// Front desk: a nurse registers a new patient. The PIN is generated here, returned once for the patient card and
// stored only as a hash, so nobody (including the clinic) can read it back later.
app.post('/patients', requireRole('nurse'), wrap(async (req, res) => {
  const { error, value } = checkNewPatient(req.body);
  if (error) return res.status(400).json({ error });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT pg_advisory_xact_lock(hashtext('register-patient'))");
    if (value.phone) {
      const dup = await c.query('SELECT card_number FROM patients WHERE lower(name)=lower($1) AND phone=$2', [value.name, value.phone]);
      if (dup.rowCount) { await c.query('ROLLBACK'); return res.status(409).json({ error: `This patient is already registered with card ${dup.rows[0].card_number}.` }); }
    }
    const id = Number((await c.query("SELECT nextval(pg_get_serial_sequence('patients','id')) AS id")).rows[0].id);
    const cardNumber = `CQ-${1000 + id}`;
    const pin = String(randomInt(1_000_000)).padStart(6, '0');
    await c.query('INSERT INTO patients (id, name, phone, age, card_number, pin_hash) VALUES ($1,$2,$3,$4,$5,$6)', [id, value.name, value.phone, value.age, cardNumber, hashSecret(pin)]);
    await c.query('COMMIT');
    await audit(req.user, 'REGISTER_PATIENT', id);
    res.status(201).json({ patient: { id, name: value.name, age: value.age, cardNumber }, pin });
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}));

// Forgotten PIN: the old one cannot be read back (only its hash is stored), so a nurse who has checked the patient's
// identity issues a new one. This also lifts a lockout caused by the forgotten PIN.
app.post('/patients/:id/reset-pin', requireRole('nurse'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Unknown patient' });
  const pin = String(randomInt(1_000_000)).padStart(6, '0');
  const { rows } = await pool.query('UPDATE patients SET pin_hash=$1 WHERE id=$2 RETURNING id, name, age, card_number AS "cardNumber"', [hashSecret(pin), id]);
  if (!rows.length) return res.status(404).json({ error: 'Unknown patient' });
  await redis.del(`login:fail:patient:${rows[0].cardNumber.toLowerCase()}`).catch(() => {});
  await audit(req.user, 'RESET_PIN', id);
  res.json({ patient: rows[0], pin });
}));

app.get('/patients/:id', ownerOrStaff('id'), wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT id, name, age, card_number AS "cardNumber" FROM patients WHERE id=$1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'not found' });
  await auditStaffRead(req, 'VIEW_PROFILE');
  res.json(rows[0]);
}));

app.get('/patients/:id/tokens', ownerOrStaff('id'), wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.id AS "tokenId", t.number, t.status, t.doctor_id AS "doctorId", d.name AS "doctorName", d.room,
            t.emergency_reason AS "emergencyReason", t.triage_status AS "triageStatus"
       FROM tokens t JOIN doctors d ON d.id=t.doctor_id
      WHERE t.patient_id=$1 AND t.status IN ('waiting','in_consult') AND t.created_at >= date_trunc('day', now())`, [req.params.id]);
  res.json(rows);
}));

// ================= Appointments =================
app.get('/patients/:id/appointments', ownerOrStaff('id'), wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT a.id, a.slot_start AS "slotStart", a.reason, a.status, d.name AS "doctorName", d.specialty
       FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.patient_id=$1 ORDER BY a.slot_start`, [req.params.id]);
  await auditStaffRead(req, 'VIEW_APPOINTMENTS');
  res.json(rows);
}));
app.post('/appointments', wrap(async (req, res) => {
  const { doctorId, slotStart, reason } = req.body || {};
  const patientId = req.user.role === 'patient' ? req.user.sub : req.body?.patientId;
  if (req.user.role === 'patient' && req.body?.patientId && Number(req.body.patientId) !== req.user.sub) return res.status(403).json({ error: 'forbidden' });
  if (isStaff(req.user) && !manages(req.user, doctorId)) return res.status(403).json({ error: 'You can only book for your own (or assigned) doctor.' });
  if (!patientId || !doctorId || !slotStart || Number.isNaN(Date.parse(slotStart))) return res.status(400).json({ error: 'patientId, doctorId, slotStart required' });
  const { rows } = await pool.query(
    `INSERT INTO appointments (patient_id, doctor_id, slot_start, reason) VALUES ($1,$2,$3,$4) RETURNING id, slot_start AS "slotStart", status`,
    [patientId, doctorId, slotStart, String(reason || '').slice(0, 200) || null]);
  if (isStaff(req.user)) await audit(req.user, 'BOOK_APPOINTMENT', Number(patientId));
  res.status(201).json(rows[0]);
}));

// ================= Prescriptions =================
app.get('/patients/:id/prescriptions', ownerOrStaff('id'), wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.id, p.medicine, p.dosage, p.morning, p.afternoon, p.night, p.with_food AS "withFood",
            p.pills_remaining AS "pillsRemaining", d.name AS "doctorName"
       FROM prescriptions p JOIN doctors d ON d.id=p.doctor_id WHERE p.patient_id=$1 ORDER BY p.id`, [req.params.id]);
  const out = rows.map((r) => {
    const perDay = [r.morning, r.afternoon, r.night].filter(Boolean).length || 1;
    const daysLeft = Math.floor(r.pillsRemaining / perDay);
    return { ...r, daysLeft, refillAlert: daysLeft <= 5 };
  });
  await auditStaffRead(req, 'VIEW_PRESCRIPTIONS');
  res.json(out);
}));

app.post('/patients/:id/prescriptions', requireRole('doctor'), wrap(async (req, res) => {
  const v = checkPrescription(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  const doctorId = req.user.doctorId;
  if (!doctorId) return res.status(403).json({ error: 'forbidden' });
  const p = v.value;
  const { rows } = await pool.query(
    `INSERT INTO prescriptions (patient_id, doctor_id, medicine, dosage, morning, afternoon, night, with_food, pills_remaining)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [req.params.id, doctorId, p.medicine, p.dosage, p.morning, p.afternoon, p.night, p.withFood, p.pills]);
  await audit(req.user, 'ADD_PRESCRIPTION', Number(req.params.id), { medicine: p.medicine });
  res.status(201).json(rows[0]);
}));

// ================= Vitals + visit notes (entered by clinicians) =================
app.get('/patients/:id/vitals', ownerOrStaff('id'), wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, recorded_by AS "recordedBy", bp_systolic AS "bpSystolic", bp_diastolic AS "bpDiastolic", pulse, spo2,
            temp_c::float AS "tempC", weight_kg::float AS "weightKg", recorded_at AS "recordedAt"
       FROM vitals WHERE patient_id=$1 ORDER BY recorded_at DESC LIMIT 30`, [req.params.id]);
  await auditStaffRead(req, 'VIEW_VITALS');
  res.json(rows);
}));
app.post('/patients/:id/vitals', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const v = checkVitals(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  const x = v.value;
  await pool.query(
    `INSERT INTO vitals (patient_id, recorded_by, bp_systolic, bp_diastolic, pulse, spo2, temp_c, weight_kg) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [req.params.id, req.user.name, x.bpSystolic, x.bpDiastolic, x.pulse, x.spo2, x.tempC, x.weightKg]);
  await audit(req.user, 'RECORD_VITALS', Number(req.params.id));
  res.status(201).json({ ok: true });
}));

app.get('/patients/:id/notes', ownerOrStaff('id'), wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, doctor_name AS "author", note, created_at AS "createdAt" FROM visit_notes WHERE patient_id=$1 ORDER BY created_at DESC LIMIT 30`, [req.params.id]);
  await auditStaffRead(req, 'VIEW_NOTES');
  res.json(rows);
}));
app.post('/patients/:id/notes', requireRole('doctor'), wrap(async (req, res) => {
  const v = checkNote(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  await pool.query('INSERT INTO visit_notes (patient_id, doctor_name, note) VALUES ($1,$2,$3)', [req.params.id, req.user.name, v.value]);
  await audit(req.user, 'ADD_VISIT_NOTE', Number(req.params.id));
  res.status(201).json({ ok: true });
}));

// ================= Doctor availability =================
// The doctor - or a nurse assigned to that doctor - can mark them away (now or scheduled), extend it, or end it early.
// Writes land in Postgres; Debezium turns them into events, so every waiting patient hears about it within seconds.
app.get('/doctors/:id/availability', wrap(async (req, res) => {
  res.json(await loadBlocks(Number(req.params.id)));
}));

app.post('/doctors/:id/availability', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const doctorId = Number(req.params.id);
  if (!manages(req.user, doctorId)) return res.status(403).json({ error: 'You are not assigned to this doctor.' });
  const v = checkAvailability(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  const { reason, note, startsAt, endsAt } = v.value;
  const overlap = await pool.query(
    'SELECT 1 FROM doctor_unavailability WHERE doctor_id=$1 AND ended_at IS NULL AND ends_at > $2 AND starts_at < $3', [doctorId, startsAt, endsAt]);
  if (overlap.rowCount) return res.status(409).json({ error: 'That overlaps an existing break. Extend or end it instead.' });
  const { rows } = await pool.query(
    `INSERT INTO doctor_unavailability (doctor_id, reason, note, starts_at, ends_at, set_by_name, set_by_role)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [doctorId, reason, note, startsAt, endsAt, req.user.name, req.user.role]);
  if (startsAt.getTime() <= Date.now() + 5000) await redis.set(`avail:notified:start:${rows[0].id}`, '1', 'EX', 86400).catch(() => {}); // CDC already tells patients
  await bustQueue(doctorId);
  await audit(req.user, 'SET_AVAILABILITY', null, { doctorId, reason });
  res.status(201).json(shapeBlock(rows[0]));
}));

async function ownedBlock(req, res) {
  const row = (await pool.query('SELECT * FROM doctor_unavailability WHERE id=$1', [req.params.id])).rows[0];
  if (!row) { res.status(404).json({ error: 'not found' }); return null; }
  if (!manages(req.user, row.doctor_id)) { res.status(403).json({ error: 'You are not assigned to this doctor.' }); return null; }
  if (row.ended_at || new Date(row.ends_at) <= new Date()) { res.status(409).json({ error: 'That break has already finished.' }); return null; }
  return row;
}

app.patch('/availability/:id', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const row = await ownedBlock(req, res); if (!row) return;
  const v = checkExtend(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  const newEnd = new Date(new Date(row.ends_at).getTime() + v.value * 60000);
  const clash = await pool.query(
    'SELECT 1 FROM doctor_unavailability WHERE doctor_id=$1 AND id<>$2 AND ended_at IS NULL AND starts_at < $3 AND ends_at > $4', [row.doctor_id, row.id, newEnd, row.ends_at]);
  if (clash.rowCount) return res.status(409).json({ error: 'Extending would overlap the next scheduled break.' });
  const upd = (await pool.query('UPDATE doctor_unavailability SET ends_at=$2, updated_at=now(), set_by_name=$3, set_by_role=$4 WHERE id=$1 RETURNING *',
    [row.id, newEnd, req.user.name, req.user.role])).rows[0];
  await bustQueue(row.doctor_id);
  await audit(req.user, 'EXTEND_AVAILABILITY', null, { doctorId: row.doctor_id, addMinutes: v.value });
  res.json(shapeBlock(upd));
}));

app.post('/availability/:id/end', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const row = await ownedBlock(req, res); if (!row) return;
  await pool.query('UPDATE doctor_unavailability SET ended_at=now(), updated_at=now(), set_by_name=$2, set_by_role=$3 WHERE id=$1', [row.id, req.user.name, req.user.role]);
  await redis.set(`avail:notified:end:${row.id}`, '1', 'EX', 86400).catch(() => {}); // CDC tells patients
  await bustQueue(row.doctor_id);
  await audit(req.user, 'END_AVAILABILITY', null, { doctorId: row.doctor_id });
  res.json({ ok: true });
}));

// Polled by the stream processor: breaks that have just begun or run out on their own (no database write happens then, so no CDC event).
app.get('/availability/due', requireRole('service'), wrap(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM doctor_unavailability WHERE ended_at IS NULL
        AND ((starts_at <= now() AND ends_at > now()) OR (ends_at <= now() AND ends_at > now() - interval '15 minutes'))`);
  const due = [];
  for (const r of rows) {
    const kind = new Date(r.ends_at) <= new Date() ? 'ENDED' : 'STARTED';
    const first = await redis.set(`avail:notified:${kind === 'ENDED' ? 'end' : 'start'}:${r.id}`, '1', 'EX', 86400, 'NX').catch(() => null);
    if (first) due.push({ kind, block: shapeBlock(r) });
  }
  res.json(due);
}));

// ================= Audit =================
// A patient may read who accessed their own record; doctors may too.
app.get('/patients/:id/access-log', ownerOrStaff('id'), wrap(async (req, res) => {
  if (req.user.role === 'nurse') return res.status(403).json({ error: 'forbidden' });
  const { rows } = await pool.query(
    `SELECT at, actor_role AS "role", COALESCE(actor_name, 'System') AS actor, action FROM audit_log
      WHERE patient_id=$1 AND actor_role IN ('doctor','nurse') ORDER BY at DESC LIMIT 25`, [req.params.id]);
  res.json(rows);
}));
// Lets the BFF record clinician reads of data held by other services (e.g. lab reports).
app.post('/audit', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const { patientId, action } = req.body || {};
  if (!Number.isInteger(patientId) || !/^[A-Z_]{3,32}$/.test(String(action))) return res.status(400).json({ error: 'bad audit entry' });
  await audit(req.user, action, patientId);
  res.json({ ok: true });
}));

app.use((err, _req, res, _next) => {
  log.error({ err: err.message }, 'unhandled error');
  res.status(500).json({ error: 'internal error' });
});

/** Demo accounts for local development. Disabled with SEED_DEMO_ACCOUNTS=false. */
async function seedDemoAccounts() {
  if (process.env.SEED_DEMO_ACCOUNTS === 'false') return;
  for (const p of DEMO_PATIENTS) {
    const { rowCount } = await pool.query('SELECT 1 FROM patients WHERE id=$1 AND pin_hash IS NULL', [p.id]);
    if (rowCount) await pool.query('UPDATE patients SET pin_hash=$1 WHERE id=$2', [hashSecret(p.pin), p.id]);
  }
  if (Number((await pool.query('SELECT count(*) FROM staff')).rows[0].count) === 0) {
    for (const s of DEMO_STAFF) {
      const { rows } = await pool.query('INSERT INTO staff (staff_code, name, role, doctor_id, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id', [s.code, s.name, s.role, s.doctorId, hashSecret(s.password)]);
      if (s.role === 'nurse') for (const d of s.doctorIds) await pool.query('INSERT INTO staff_doctors (staff_id, doctor_id) VALUES ($1,$2)', [rows[0].id, d]);
    }
  }
  log.info('demo accounts ready');
}

await withRetry('postgres', () => pool.query('SELECT 1'), log);
await seedDemoAccounts();
app.listen(PORT, () => log.info({ port: PORT }, 'core-api listening'));
