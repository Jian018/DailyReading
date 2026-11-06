import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'scrollmind_admin';
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  return s;
}

function sign(payload) {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

function eq(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function isSameOrigin(req) {
  try {
    const origin = new URL(req.headers.origin || '');
    const host = req.headers.host;
    return origin.protocol === 'https:' && origin.host === host ||
      origin.protocol === 'http:' && origin.hostname === 'localhost' && origin.host === host;
  } catch { return false; }
}

export function setSession(res) {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + MAX_AGE * 1000, v: 1 })).toString('base64url');
  const token = `${payload}.${sign(payload)}`;
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${MAX_AGE}`);
}

export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}

export function isAdmin(req) {
  try {
    const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE_NAME}=`));
    if (!raw) return false;
    const [payload, signature, extra] = raw.slice(COOKIE_NAME.length + 1).split('.');
    if (!payload || !signature || extra || !eq(sign(payload), signature)) return false;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed.v === 1 && Number.isFinite(parsed.exp) && parsed.exp > Date.now();
  } catch { return false; }
}

export function checkPassword(password) {
  const expected = process.env.ADMIN_PASSWORD || '';
  if (expected.length < 20) throw new Error('ADMIN_PASSWORD must be at least 20 characters.');
  return typeof password === 'string' && eq(expected, password);
}

export function json(res, status, body) {
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(JSON.stringify(body));
}
