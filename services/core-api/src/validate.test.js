import test from 'node:test';
import assert from 'node:assert/strict';
import { checkVitals, checkNote, checkPrescription, maskName, checkAvailability, checkExtend, checkEmergency, checkNewPatient, EMERGENCY_REASONS } from './validate.js';

test('vitals: accepts a normal set, rejects out-of-range and inconsistent values', () => {
  assert.deepEqual(checkVitals({ bpSystolic: 120, bpDiastolic: 80, pulse: 70 }).value.pulse, 70);
  assert.ok(checkVitals({ pulse: 500 }).error);
  assert.ok(checkVitals({}).error);
  assert.ok(checkVitals({ bpSystolic: 120 }).error);
  assert.ok(checkVitals({ bpSystolic: 80, bpDiastolic: 90 }).error);
  assert.ok(checkVitals({ tempC: 'hot' }).error);
});

test('notes: length limits', () => {
  assert.ok(checkNote({ note: 'ab' }).error);
  assert.equal(checkNote({ note: '  Review in 2 weeks  ' }).value, 'Review in 2 weeks');
  assert.ok(checkNote({ note: 'x'.repeat(2001) }).error);
});

test('prescription: needs a slot, sane pill count', () => {
  const ok = { medicine: 'Metformin 500mg', dosage: '1 tablet', pills: 30, morning: true };
  assert.equal(checkPrescription(ok).value.pills, 30);
  assert.ok(checkPrescription({ ...ok, morning: false }).error);
  assert.ok(checkPrescription({ ...ok, pills: 0 }).error);
  assert.ok(checkPrescription({ ...ok, medicine: '' }).error);
});

test('maskName hides surnames from other patients', () => {
  assert.equal(maskName('Sara Thomas'), 'Sara T.');
  assert.equal(maskName('Madonna'), 'Madonna');
});

test('availability: valid immediate and scheduled blocks', () => {
  const now = Date.UTC(2026, 0, 1, 10, 0, 0);
  const a = checkAvailability({ reason: 'rounds', minutes: 30 }, now);
  assert.equal(a.value.endsAt - a.value.startsAt, 30 * 60000);
  const b = checkAvailability({ reason: 'meal', minutes: 45, startsAt: new Date(now + 3600_000).toISOString(), note: ' lunch ' }, now);
  assert.equal(b.value.note, 'lunch');
});
test('availability: rejects bad reason, duration, past and far-future starts', () => {
  const now = Date.now();
  assert.ok(checkAvailability({ reason: 'nap', minutes: 10 }, now).error);
  assert.ok(checkAvailability({ reason: 'break', minutes: 0 }, now).error);
  assert.ok(checkAvailability({ reason: 'break', minutes: 600 }, now).error);
  assert.ok(checkAvailability({ reason: 'break', minutes: 10, startsAt: new Date(now - 3600_000).toISOString() }, now).error);
  assert.ok(checkAvailability({ reason: 'break', minutes: 10, startsAt: new Date(now + 48 * 3600_000).toISOString() }, now).error);
  assert.ok(checkExtend({ addMinutes: 0 }).error);
  assert.equal(checkExtend({ addMinutes: 15 }).value, 15);
});

test('emergency: only listed reasons are valid, with triage levels', () => {
  assert.equal(checkEmergency(undefined).value, null);
  assert.equal(checkEmergency('').value, null);
  assert.deepEqual(checkEmergency('chest_pain').value, { reason: 'chest_pain', level: 1 });
  assert.equal(checkEmergency('injury').value.level, 2);
  assert.ok(checkEmergency('headache').error);
  assert.ok(checkEmergency('__proto__').error);
  assert.ok(checkEmergency(42).error);
  assert.equal(Object.keys(EMERGENCY_REASONS).length, 10);
});

test('new patient: name, age and phone are checked', () => {
  assert.deepEqual(checkNewPatient({ name: '  Meena   Pillai ', age: 29, phone: '' }).value, { name: 'Meena Pillai', age: 29, phone: null });
  assert.equal(checkNewPatient({ name: 'മീന', age: 0 }).value.name, 'മീന');
  assert.ok(checkNewPatient({ name: 'A', age: 30 }).error);
  assert.ok(checkNewPatient({ name: '<script>', age: 30 }).error);
  assert.ok(checkNewPatient({ name: 'Meena', age: 130 }).error);
  assert.ok(checkNewPatient({ name: 'Meena' }).error);
  assert.ok(checkNewPatient({ name: 'Meena', age: 30, phone: 'call me' }).error);
});
