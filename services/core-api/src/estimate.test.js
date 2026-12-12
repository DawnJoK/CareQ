import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateWaitMinutes, leaveInMinutes, nextAverage, adjustForBlocks } from './estimate.js';

test('wait grows with patients ahead', () => {
  assert.equal(estimateWaitMinutes({ ahead: 0, avgMin: 10 }), 0);
  assert.equal(estimateWaitMinutes({ ahead: 3, avgMin: 10 }), 30);
});
test('adds the remainder of the running consultation', () => {
  assert.equal(estimateWaitMinutes({ ahead: 2, avgMin: 10, currentElapsedMin: 4 }), 26);
});
test('overrunning consult still counts at least 1 minute', () => {
  assert.equal(estimateWaitMinutes({ ahead: 0, avgMin: 10, currentElapsedMin: 25 }), 1);
});
test('leave-in never negative', () => {
  assert.equal(leaveInMinutes(10, 20), 0);
  assert.equal(leaveInMinutes(60, 20), 35);
});
test('EMA moves toward observation', () => {
  assert.equal(nextAverage(10, 20), 13);
});
test('fractional averages still give whole minutes', () => {
  const m = estimateWaitMinutes({ ahead: 2, avgMin: 10.3, currentElapsedMin: 4.2 });
  assert.equal(Number.isInteger(m), true);
  assert.equal(m, 27);
});

const T0 = Date.UTC(2026, 0, 1, 10, 0, 0);
const at = (min) => new Date(T0 + min * 60000).toISOString();

test('a break in progress delays everyone by the time left in it', () => {
  assert.equal(adjustForBlocks(10, [{ startsAt: at(-5), endsAt: at(20) }], T0), 30);
});
test('a later break only delays patients whose turn comes after it starts', () => {
  const later = [{ startsAt: at(30), endsAt: at(60) }];
  assert.equal(adjustForBlocks(10, later, T0), 10); // seen before the break
  assert.equal(adjustForBlocks(40, later, T0), 70); // seen after it
});
test('finished blocks are ignored and no blocks changes nothing', () => {
  assert.equal(adjustForBlocks(15, [{ startsAt: at(-60), endsAt: at(-30) }], T0), 15);
  assert.equal(adjustForBlocks(15, [], T0), 15);
});
