import express from 'express';
import rateLimit from 'express-rate-limit';
import { MongoClient, ObjectId } from 'mongodb';
import {
  promClient as client, createLogger, initMetrics, httpMetrics, metricsHandler, createKafka, withRetry, TOPICS,
  authenticate, requireRole, ownerOrStaff, isStaff,
} from '@careq/common';
import { flagValue, plainSummary } from './ranges.js';

const log = createLogger('lab-service');
initMetrics('lab-service');
const PORT = Number(process.env.PORT || 3002);

const uploaded = new client.Counter({ name: 'lab_reports_uploaded_total', help: 'Lab reports stored' });
const checkinsTotal = new client.Counter({ name: 'medication_checkins_total', help: 'Medication check-ins', labelNames: ['taken'] });

const mongo = new MongoClient(process.env.MONGO_URL || 'mongodb://localhost:27017/careq_labs');
await withRetry('mongo', () => mongo.connect(), log);
const db = mongo.db();
const reports = db.collection('lab_reports');
const checkins = db.collection('medication_checkins');
await reports.createIndex({ patientId: 1, createdAt: -1 });
await checkins.createIndex({ patientId: 1, date: 1 });

const producer = createKafka('lab-service').producer();
await withRetry('kafka', () => producer.connect(), log);

async function storeReport({ patientId, testName, values, source = 'lab-console' }) {
  const enriched = values.map((v) => ({ ...v, ...flagValue(v.name, Number(v.value)), value: Number(v.value) }));
  const doc = {
    patientId: Number(patientId), testName, source, values: enriched,
    summary: plainSummary(enriched), createdAt: new Date(),
  };
  const { insertedId } = await reports.insertOne(doc);
  uploaded.inc();
  const outOfRange = enriched.filter((v) => v.status === 'low' || v.status === 'high').map((v) => v.name);
  await producer.send({
    topic: TOPICS.LAB_RESULTS,
    messages: [{ key: String(patientId), value: JSON.stringify({
      type: 'LAB_REPORT_READY', reportId: String(insertedId), patientId: doc.patientId, testName, outOfRange, at: doc.createdAt,
    }) }],
  });
  log.info({ reportId: String(insertedId), outOfRange: outOfRange.length }, 'lab report stored + event published');
  return { id: String(insertedId), ...doc };
}

// Seed one historic report so the UI has data on first run.
if ((await reports.countDocuments()) === 0) {
  await reports.insertOne({
    patientId: 1, testName: 'Diabetes & Lipid Panel', source: 'seed', createdAt: new Date(Date.now() - 7 * 864e5),
    values: [['HbA1c', 7.4], ['Fasting Glucose', 138], ['LDL', 126]].map(([name, value]) => ({ name, value, ...flagValue(name, value) })),
    summary: '',
  });
  const seeded = await reports.findOne({ source: 'seed' });
  await reports.updateOne({ _id: seeded._id }, { $set: { summary: plainSummary(seeded.values) } });
}

const app = express();
app.use(express.json());
app.use(httpMetrics());
// Generous ceiling (all app traffic arrives from the BFF's address); stops a runaway or hostile caller.
app.use(rateLimit({ windowMs: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MIN || 6000), standardHeaders: true, legacyHeaders: false, skip: (r) => r.path === '/metrics' || r.path === '/health' }));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/metrics', metricsHandler);
app.use(authenticate()); // every route below needs a valid token
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const shape = (d) => ({ id: String(d._id), patientId: d.patientId, testName: d.testName, values: d.values, summary: d.summary, createdAt: d.createdAt });

app.post('/reports', requireRole('doctor', 'nurse'), wrap(async (req, res) => {
  const { patientId, testName, values } = req.body || {};
  if (!patientId || typeof testName !== 'string' || !testName.trim() || testName.length > 80 || !Array.isArray(values) || !values.length || values.length > 30
    || values.some((v) => typeof v?.name !== 'string' || v.name.length > 40 || !Number.isFinite(Number(v.value)))) {
    return res.status(400).json({ error: 'patientId, testName and numeric values[] required' });
  }
  res.status(201).json(await storeReport({ patientId, testName, values }));
}));

app.get('/patients/:id/reports', ownerOrStaff('id'), wrap(async (req, res) => {
  const docs = await reports.find({ patientId: Number(req.params.id) }).sort({ createdAt: -1 }).limit(20).toArray();
  res.json(docs.map(shape));
}));

app.get('/reports/:id', wrap(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'bad id' });
  const d = await reports.findOne({ _id: new ObjectId(req.params.id) });
  if (!d) return res.status(404).json({ error: 'not found' });
  if (req.user.role === 'patient' && d.patientId !== req.user.sub) return res.status(403).json({ error: 'forbidden' });
  if (req.user.role !== 'patient' && !isStaff(req.user)) return res.status(403).json({ error: 'forbidden' });
  res.json(shape(d));
}));

// Daily medication check-ins (NoSQL: high-write, flexible shape)
app.post('/checkins', requireRole('patient'), wrap(async (req, res) => {
  const patientId = req.user.sub; // a patient can only check in for themselves
  const { taken = true } = req.body || {};
  // rebuild every query value from a checked type so request objects can never become query operators
  const prescriptionId = Number(req.body?.prescriptionId);
  const slot = ['morning', 'afternoon', 'night'].find((x) => x === req.body?.slot);
  if (!Number.isInteger(prescriptionId) || prescriptionId < 1 || !slot) return res.status(400).json({ error: 'patientId, prescriptionId, slot required' });
  const date = new Date().toISOString().slice(0, 10);
  await checkins.updateOne(
    { patientId: Number(patientId), prescriptionId, slot, date },
    { $set: { taken: !!taken, at: new Date() } }, { upsert: true });
  checkinsTotal.inc({ taken: String(!!taken) });
  res.status(201).json({ ok: true });
}));
app.get('/patients/:id/checkins', ownerOrStaff('id'), wrap(async (req, res) => {
  // only a plain YYYY-MM-DD string: ?date[$ne]=x would otherwise reach MongoDB as an operator
  const asked = String(req.query.date ?? '');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : new Date().toISOString().slice(0, 10);
  res.json(await checkins.find({ patientId: Number(req.params.id), date }, { projection: { _id: 0 } }).toArray());
}));

app.use((err, _req, res, _next) => { log.error({ err: err.message }, 'unhandled'); res.status(500).json({ error: 'internal error' }); });
app.listen(PORT, () => log.info({ port: PORT }, 'lab-service listening'));
