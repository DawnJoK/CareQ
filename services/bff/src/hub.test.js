import test from 'node:test';
import assert from 'node:assert/strict';
import { Hub } from './hub.js';

const fakeWs = () => ({ readyState: 1, sent: [], send(m) { this.sent.push(JSON.parse(m)); } });

test('delivers patient notifications only to that patient', () => {
  const hub = new Hub();
  const a = fakeWs(), b = fakeWs();
  hub.add(a).patientId = 1; hub.add(b).patientId = 2;
  assert.equal(hub.dispatch({ type: 'NEAR_TURN', patientId: 1 }), 1);
  assert.equal(a.sent.length, 1); assert.equal(b.sent.length, 0);
});
test('board updates reach doctor subscribers', () => {
  const hub = new Hub();
  const a = fakeWs(); hub.add(a).doctorIds.add(3);
  assert.equal(hub.dispatch({ type: 'QUEUE_BOARD', doctorId: 3 }), 1);
  assert.equal(hub.dispatch({ type: 'QUEUE_BOARD', doctorId: 4 }), 0);
});

test('emergency alerts reach clinic staff only, never patients', () => {
  const hub = new Hub();
  const staff = fakeWs(), patient = fakeWs(), owner = fakeWs();
  const c = hub.add(staff); c.staff = true; c.manages = new Set([1]);
  const other = fakeWs(); const o = hub.add(other); o.staff = true; o.manages = new Set([2]); // another doctor's team
  hub.add(patient).patientId = 9;
  hub.add(owner).patientId = 3;
  assert.equal(hub.dispatch({ type: 'EMERGENCY_ALERT', patientId: 3, doctorId: 1 }), 1);
  assert.equal(staff.sent.length, 1); assert.equal(other.sent.length, 0); assert.equal(patient.sent.length, 0); assert.equal(owner.sent.length, 0);
});
