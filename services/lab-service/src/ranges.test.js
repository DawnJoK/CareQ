import test from 'node:test';
import assert from 'node:assert/strict';
import { flagValue, plainSummary } from './ranges.js';

test('flags high and normal', () => {
  assert.equal(flagValue('HbA1c', 7.2).status, 'high');
  assert.equal(flagValue('HbA1c', 5.0).status, 'normal');
  assert.equal(flagValue('Hemoglobin', 9).status, 'low');
});
test('unknown test is not flagged', () => assert.equal(flagValue('Mystery', 1).status, 'unknown'));
test('plain summary mentions abnormal values', () => {
  const v = [{ name: 'HbA1c', value: 7.2, unit: '%', status: 'high', range: '4-5.6 %' }];
  assert.match(plainSummary(v), /HbA1c is higher than normal/);
  assert.match(plainSummary([]), /Good news/);
});
