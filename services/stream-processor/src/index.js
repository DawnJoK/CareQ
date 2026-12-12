/**
 * Stream processor: the "event streaming + CDC" brain.
 *  1. Consumes Debezium CDC events for the Postgres `tokens` table  -> invalidates Redis cache,
 *     refreshes doctor consult-time EMA, publishes "N patients ahead of you" notifications.
 *  2. Consumes lab.results events -> publishes "Report Ready" notifications.
 */
import express from 'express';
import {
  promClient as client, createLogger, initMetrics, metricsHandler, createKafka, createRedis, withRetry, TOPICS, signToken,
} from '@careq/common';
import { queueNotification, labNotification, availabilityNotification, emergencyAlert, emergencyRegistered, triageUpdate } from './notify.js';

const log = createLogger('stream-processor');
initMetrics('stream-processor');
const PORT = Number(process.env.PORT || 3003);
const CORE = process.env.CORE_API_URL || 'http://localhost:3001';
const CLINIC_TZ = process.env.CLINIC_TZ || 'Asia/Kolkata';

const cdcProcessed = new client.Counter({ name: 'stream_cdc_events_processed_total', help: 'CDC events handled', labelNames: ['op'] });
const availProcessed = new client.Counter({ name: 'stream_availability_events_processed_total', help: 'Doctor availability events handled', labelNames: ['kind'] });
const labProcessed = new client.Counter({ name: 'stream_lab_events_processed_total', help: 'Lab events handled' });
const notificationsSent = new client.Counter({ name: 'stream_notifications_published_total', help: 'Notifications published', labelNames: ['type'] });
const lastEventTs = new client.Gauge({ name: 'stream_last_event_timestamp_seconds', help: 'Unix time of last processed event', labelNames: ['topic'] });
const lag = new client.Gauge({ name: 'stream_consumer_lag', help: 'Consumer offset lag', labelNames: ['topic'] });
const failures = new client.Counter({ name: 'stream_processing_failures_total', help: 'Event handling errors', labelNames: ['topic'] });

const redis = createRedis();
const kafka = createKafka('stream-processor');
const producer = kafka.producer();
await withRetry('kafka producer', () => producer.connect(), log);

async function publish(notification) {
  await producer.send({
    topic: TOPICS.NOTIFICATIONS,
    messages: [{ key: String(notification.patientId ?? notification.doctorId ?? 'all'), value: JSON.stringify({ ...notification, at: new Date().toISOString() }) }],
  });
  notificationsSent.inc({ type: notification.type });
}

// short-lived service token: the processor is an internal caller, not a user
const serviceHeaders = () => ({ Authorization: `Bearer ${signToken({ sub: 0, role: 'service', name: 'stream-processor' }, { expiresInSec: 60 })}` });

async function fetchQueue(doctorId) {
  const r = await fetch(`${CORE}/queue/${doctorId}?nocache=1`, { headers: serviceHeaders(), signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`core-api ${r.status}`);
  return r.json();
}

/** Tell every waiting patient what the doctor's availability change means for them. */
async function announceAvailability(kind, block, doctorId) {
  const q = await fetchQueue(doctorId);
  await publish({ type: 'QUEUE_BOARD', doctorId, nowServing: q.nowServing, waitingCount: q.waiting.length, availability: q.availability.state });
  for (const entry of q.waiting) await publish(availabilityNotification(kind, block, q.doctor.name, entry, CLINIC_TZ));
  availProcessed.inc({ kind });
}

async function handleAvailabilityChange(row) {
  const doctorId = row.doctor_id;
  await redis.del(`cache:queue:${doctorId}`);
  if (row.__op === 'r') return; // snapshot: rebuild cache only
  const block = { reason: row.reason, startsAt: row.starts_at, endsAt: row.ends_at, setBy: row.set_by_name };
  let kind;
  if (row.ended_at) {
    // back early -> tell patients; cancelling a break that never started is silent
    if (new Date(row.starts_at) > new Date(row.ended_at)) return;
    kind = 'ENDED';
  } else if (row.__op === 'c') kind = new Date(row.starts_at) <= new Date(Date.now() + 5000) ? 'STARTED' : 'SCHEDULED';
  else kind = 'CHANGED';
  await announceAvailability(kind, block, doctorId);
}

// Breaks that begin or run out on their own cause no database write, so poll for them.
async function pollDueAvailability() {
  try {
    const r = await fetch(`${CORE}/availability/due`, { headers: serviceHeaders(), signal: AbortSignal.timeout(4000) });
    if (!r.ok) return;
    for (const { kind, block } of await r.json()) {
      await redis.del(`cache:queue:${block.doctorId}`);
      await announceAvailability(kind, block, block.doctorId);
    }
  } catch (err) { log.warn({ err: err.message }, 'availability poll failed'); }
}

async function handleTokenChange(row) {
  const op = row.__op; // c=create u=update d=delete r=snapshot
  const doctorId = row.doctor_id;
  await redis.del(`cache:queue:${doctorId}`); // CDC-driven cache invalidation

  if (row.status === 'done' && row.started_at && row.ended_at) {
    const mins = (new Date(row.ended_at) - new Date(row.started_at)) / 60000;
    const prev = Number((await redis.get(`avg:${doctorId}`)) ?? 10);
    const next = Math.round((0.3 * mins + 0.7 * prev) * 10) / 10;
    await redis.set(`avg:${doctorId}`, String(next));
  }
  if (op === 'r') return; // snapshot rows rebuild cache only, no patient notifications

  const q = await fetchQueue(doctorId);
  await publish({ type: 'QUEUE_BOARD', doctorId, nowServing: q.nowServing, waitingCount: q.waiting.length });
  if (row.status === 'in_consult') {
    await publish({ type: 'YOUR_TURN', patientId: row.patient_id, tokenId: row.id, number: row.number, doctorName: q.doctor.name, room: q.doctor.room,
      message: `It's your turn! Please go to ${q.doctor.room} (${q.doctor.name}).` });
  }
  for (const entry of q.waiting) await publish(queueNotification(entry, q.doctor.name));

  // Emergency booking: alert the clinic team, reassure the patient, and report staff decisions back to the patient.
  if (op === 'c' && row.emergency_reason) {
    const who = q.waiting.find((w) => w.tokenId === row.id);
    await publish(emergencyAlert({ reason: row.emergency_reason, level: row.triage_level, number: row.number, tokenId: row.id, doctorId, doctorName: q.doctor.name, patientName: who?.patientName ?? 'A patient' }));
    if (row.triage_status === 'pending') await publish(emergencyRegistered(row.patient_id, row.triage_level));
  }
  if (op === 'u' && ['confirmed', 'downgraded'].includes(row.triage_status)) {
    const first = await redis.set(`triage:notified:${row.id}:${row.triage_status}`, '1', 'EX', 86400, 'NX');
    if (first) await publish(triageUpdate(row.patient_id, row.triage_status));
  }
}

async function runConsumer(topic, groupId, handler) {
  const consumer = kafka.consumer({ groupId });
  consumer.on(consumer.events.END_BATCH_PROCESS, ({ payload }) => lag.set({ topic }, Number(payload.offsetLag)));
  await withRetry(`consumer ${topic}`, async () => { await consumer.connect(); await consumer.subscribe({ topic, fromBeginning: true }); }, log);
  await consumer.run({
    eachMessage: async ({ message }) => {
      try {
        if (!message.value) return;
        await handler(JSON.parse(message.value.toString()));
        lastEventTs.set({ topic }, Date.now() / 1000);
      } catch (err) {
        failures.inc({ topic });
        log.error({ topic, err: err.message }, 'event handling failed');
      }
    },
  });
  log.info({ topic, groupId }, 'consumer running');
}

await runConsumer(TOPICS.TOKEN_CDC, 'queue-projector', async (row) => {
  await handleTokenChange(row);
  cdcProcessed.inc({ op: row.__op ?? '?' });
});
await runConsumer(TOPICS.AVAILABILITY_CDC, 'availability-notifier', handleAvailabilityChange);
setInterval(pollDueAvailability, 20_000);
await runConsumer(TOPICS.LAB_RESULTS, 'lab-notifier', async (evt) => {
  await publish(labNotification(evt));
  labProcessed.inc();
});

const app = express();
app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/metrics', metricsHandler);
app.listen(PORT, () => log.info({ port: PORT }, 'stream-processor listening'));
