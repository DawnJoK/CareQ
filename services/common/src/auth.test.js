import test from 'node:test';
import assert from 'node:assert/strict';
import { hashSecret, verifySecret, signToken, verifyToken, authenticate, requireRole, ownerOrStaff } from './auth.js';

test('hash/verify round trip, wrong secret and missing hash rejected', () => {
  const h = hashSecret('s3cret');
  assert.equal(verifySecret('s3cret', h), true);
  assert.equal(verifySecret('nope', h), false);
  assert.equal(verifySecret('anything', null), false);
  assert.notEqual(hashSecret('s3cret'), h); // salted
});

test('token round trip carries claims', () => {
  const t = signToken({ sub: 7, role: 'doctor' }, { secret: 'k' });
  const p = verifyToken(t, { secret: 'k' });
  assert.equal(p.sub, 7);
  assert.equal(p.role, 'doctor');
});

test('tampered, wrong-key and expired tokens are rejected', () => {
  const t = signToken({ sub: 1, role: 'patient' }, { secret: 'k' });
  const [h, , s] = t.split('.');
  const forgedBody = Buffer.from(JSON.stringify({ sub: 1, role: 'doctor', exp: 9999999999 })).toString('base64url');
  assert.equal(verifyToken(`${h}.${forgedBody}.${s}`, { secret: 'k' }), null);
  assert.equal(verifyToken(t, { secret: 'other' }), null);
  const old = signToken({ sub: 1 }, { secret: 'k', expiresInSec: 10, now: Date.now() - 60_000 });
  assert.equal(verifyToken(old, { secret: 'k' }), null);
});

test('alg:none tokens are rejected', () => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  assert.equal(verifyToken(`${b({ alg: 'none' })}.${b({ sub: 1, role: 'doctor', exp: 9999999999 })}.`, { secret: 'k' }), null);
});

const run = (mw, req) => {
  const out = {};
  const res = { status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  mw(req, res, () => { out.next = true; });
  return out;
};

test('authenticate: 401 without token, passes valid token, skips public paths', () => {
  const auth = authenticate({ publicPaths: ['/health'] });
  assert.equal(run(auth, { path: '/x', headers: {} }).status, 401);
  assert.equal(run(auth, { path: '/health', headers: {} }).next, true);
  const req = { path: '/x', headers: { authorization: `Bearer ${signToken({ sub: 1, role: 'patient' })}` } };
  assert.equal(run(auth, req).next, true);
  assert.equal(req.user.role, 'patient');
});

test('requireRole and ownerOrStaff enforce RBAC', () => {
  assert.equal(run(requireRole('doctor'), { user: { role: 'nurse' } }).status, 403);
  assert.equal(run(requireRole('doctor', 'nurse'), { user: { role: 'nurse' } }).next, true);
  const own = ownerOrStaff('id');
  assert.equal(run(own, { user: { role: 'patient', sub: 3 }, params: { id: '3' } }).next, true);
  assert.equal(run(own, { user: { role: 'patient', sub: 3 }, params: { id: '4' } }).status, 403);
  assert.equal(run(own, { user: { role: 'doctor', sub: 1 }, params: { id: '4' } }).next, true);
});
