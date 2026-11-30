import { DEFAULT_TIMEZONE, validTimezone } from '../journal-shared.js';

export class JournalError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function authEnvironment() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key) {
    throw new JournalError(503, 'Journal sign-in is not configured yet.');
  }
  return { url, key };
}

export async function authRequest(path, { token, method = 'GET', body } = {}) {
  const { url, key } = authEnvironment();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method, headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw new JournalError(429, 'Too many sign-in attempts. Please wait before trying again.');
    if (response.status >= 500) throw new JournalError(503, 'Sign-in service is temporarily unavailable.');
    throw new JournalError(401, path === 'token?grant_type=password'
      ? 'Email or password is incorrect, or the account is not confirmed.'
      : 'Please sign in to your journal again.');
  }
  return data;
}

export function readCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split(/=(.*)/s).slice(0, 2)));
}

export function sessionCookies(req, res, session) {
  const secure = req.headers.host?.split(':')[0] === 'localhost' ? '' : '; Secure';
  const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly${secure}; SameSite=Strict; Max-Age=${age}`;
  res.setHeader('Set-Cookie', [
    cookie('scrollmind_journal_access', session?.access_token || '', session ? Math.max(1, Number(session.expires_in) || 3600) : 0),
    cookie('scrollmind_journal_refresh', session?.refresh_token || '', session ? 60 * 60 * 24 * 30 : 0)
  ]);
}

export async function requireJournalUser(req) {
  const token = readCookies(req).scrollmind_journal_access;
  if (!token) throw new JournalError(401, 'Sign in to your private journal.');
  // Verify against Auth; never trust a client-provided user ID or decoded JWT alone.
  const user = await authRequest('user', { token });
  if (!/^[0-9a-f-]{36}$/i.test(user.id || '')) throw new JournalError(401, 'Please sign in again.');
  return { user, token };
}

export function publicUser(user) {
  return { id: user.id, email: user.email, timezone: validTimezone(user.user_metadata?.timezone) ? user.user_metadata.timezone : DEFAULT_TIMEZONE };
}
