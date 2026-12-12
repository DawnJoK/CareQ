// Authentication + authorization primitives (no third-party deps: node:crypto only).
//  - scrypt password/PIN hashing, constant-time verify
//  - HS256 JWTs (signed, expiring) carrying { sub, role, name, doctorId }
//  - Express middleware: authenticate, requireRole, ownerOrStaff
import crypto from 'node:crypto';

export const STAFF_ROLES = ['doctor', 'nurse'];
export const isStaff = (u) => STAFF_ROLES.includes(u?.role);

const DEFAULT_SECRET = 'dev-only-insecure-secret-change-me';
export const jwtSecret = () => process.env.JWT_SECRET || DEFAULT_SECRET;
export const usingDefaultSecret = () => jwtSecret() === DEFAULT_SECRET;

export function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(secret), salt, 32);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifySecret(secret, stored) {
  // Always do the same amount of work so unknown users are not distinguishable by timing.
  const [alg, saltB64, keyB64] = (stored || '').split('$');
  const salt = alg === 'scrypt' ? Buffer.from(saltB64, 'base64') : Buffer.alloc(16);
  const key = crypto.scryptSync(String(secret), salt, 32);
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  return expected.length === key.length && crypto.timingSafeEqual(key, expected);
}

const b64u = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const sign = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

export function signToken(claims, { expiresInSec = 3600, secret = jwtSecret(), now = Date.now() } = {}) {
  const iat = Math.floor(now / 1000);
  const head = b64u({ alg: 'HS256', typ: 'JWT' });
  const body = b64u({ ...claims, iat, exp: iat + expiresInSec });
  return `${head}.${body}.${sign(`${head}.${body}`, secret)}`;
}

/** Returns the payload, or null if the token is malformed, tampered with, or expired. */
export function verifyToken(token, { secret = jwtSecret(), now = Date.now() } = {}) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    if (header.alg !== 'HS256') return null; // blocks alg:none / downgrade tricks
    const expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`, secret));
    const given = Buffer.from(parts[2]);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (!payload.exp || payload.exp * 1000 < now) return null;
    return payload;
  } catch { return null; }
}

export const bearer = (header) => (header && header.startsWith('Bearer ') ? header.slice(7) : null);

/** Express middleware: 401 unless a valid bearer token is present (except for publicPaths). */
export function authenticate({ publicPaths = [] } = {}) {
  return (req, res, next) => {
    if (publicPaths.includes(req.path)) return next();
    const payload = verifyToken(bearer(req.headers.authorization));
    if (!payload) return res.status(401).json({ error: 'unauthenticated' });
    req.user = payload;
    next();
  };
}

export const requireRole = (...roles) => (req, res, next) => (roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'forbidden' }));

/** Patients may only touch their own record (:param); clinicians and internal services may touch any. */
export const ownerOrStaff = (param = 'id') => (req, res, next) => {
  const u = req.user;
  if (u?.role === 'patient') return String(u.sub) === String(req.params[param]) ? next() : res.status(403).json({ error: 'forbidden' });
  return isStaff(u) || u?.role === 'service' ? next() : res.status(403).json({ error: 'forbidden' });
};
