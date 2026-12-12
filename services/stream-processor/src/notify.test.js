import test from 'node:test';
import assert from 'node:assert/strict';
import { queueNotification, labNotification, availabilityNotification, emergencyAlert, emergencyRegistered, triageUpdate } from './notify.js';

test('3 ahead -> NEAR_TURN', () => {
  const n = queueNotification({ patientId: 1, tokenId: 9, number: 7, ahead: 3, etaMinutes: 24 }, 'Dr. Rao');
  assert.equal(n.type, 'NEAR_TURN');
  assert.match(n.message, /3 patients ahead of you/);
});
test('0 ahead -> NEXT_IN_LINE', () => assert.equal(queueNotification({ patientId: 1, ahead: 0, etaMinutes: 1 }, 'X').type, 'NEXT_IN_LINE'));
test('far back -> plain update', () => assert.equal(queueNotification({ patientId: 1, ahead: 9, etaMinutes: 80 }, 'X').type, 'QUEUE_UPDATE'));
test('lab flagged text', () => {
  const n = labNotification({ patientId: 1, testName: 'Panel', outOfRange: ['HbA1c'] });
  assert.match(n.message, /HbA1c outside normal range/);
});

const blk = { reason: 'rounds', startsAt: '2026-01-01T05:30:00Z', endsAt: '2026-01-01T06:15:00Z', setBy: 'Nurse Joy Thomas' };
const ent = { patientId: 3, tokenId: 9, etaMinutes: 52 };

test('doctor on rounds: reason, return time (clinic time zone), who set it, new wait', () => {
  const n = availabilityNotification('STARTED', blk, 'Dr. Rao', ent, 'Asia/Kolkata');
  assert.equal(n.type, 'DOCTOR_DELAY');
  assert.match(n.message, /Dr\. Rao is on rounds until about 11:45 am/i);
  assert.match(n.message, /updated by Nurse Joy Thomas/);
  assert.match(n.message, /about 52 min/);
});
test('scheduled break announces the window ahead of time', () => {
  const n = availabilityNotification('SCHEDULED', { ...blk, reason: 'meal' }, 'Dr. Rao', ent, 'Asia/Kolkata');
  assert.equal(n.type, 'DOCTOR_SCHEDULED');
  assert.match(n.message, /on a meal break from 11:00 am to 11:45 am/i);
});
test('doctor back message', () => {
  const n = availabilityNotification('ENDED', blk, 'Dr. Rao', ent);
  assert.equal(n.type, 'DOCTOR_BACK');
  assert.match(n.message, /is back/);
});
test('unknown reason falls back safely', () => assert.match(availabilityNotification('STARTED', { ...blk, reason: 'xyz' }, 'Dr. Rao', ent).message, /briefly unavailable/));

test('emergency alert for staff names patient, reason, level and doctor', () => {
  const a = emergencyAlert({ reason: 'chest_pain', level: 1, number: 7, tokenId: 9, doctorId: 1, doctorName: 'Dr. Rao', patientName: 'Sara Thomas' });
  assert.equal(a.type, 'EMERGENCY_ALERT');
  assert.match(a.message, /IMMEDIATE emergency: Chest pain or pressure\. Sara Thomas, token #7 for Dr\. Rao/);
  assert.equal(emergencyAlert({ reason: 'injury', level: 2, number: 1, doctorName: 'D', patientName: 'P' }).message.startsWith('URGENT'), true);
});
test('patient messages for emergency registration and triage outcome', () => {
  assert.match(emergencyRegistered(3, 1).message, /call 108/);
  assert.match(triageUpdate(3, 'downgraded').message, /regular queue/);
  assert.match(triageUpdate(3, 'confirmed').message, /confirmed your priority/);
});
