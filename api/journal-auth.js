import { isSameOrigin, json } from '../lib/auth.js';
import { authRequest, JournalError, publicUser, readCookies, requireJournalUser, sessionCookies } from '../lib/journal-auth.js';
import { validTimezone } from '../journal-shared.js';

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' });
  if (req.method === 'POST' && !isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  try {
    if (req.method === 'GET') {
      try {
        const { user } = await requireJournalUser(req);
        return json(res, 200, { user: publicUser(user) });
      } catch (error) {
        if (error.status !== 401) throw error;
        const refresh = readCookies(req).scrollmind_journal_refresh;
        if (!refresh) return json(res, 200, { user: null });
        const session = await authRequest('token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: refresh } });
        sessionCookies(req, res, session);
        return json(res, 200, { user: publicUser(session.user) });
      }
    }
    const body = req.body || {};
    if (body.action === 'logout') {
      const token = readCookies(req).scrollmind_journal_access;
      sessionCookies(req, res, null);
      if (token) await authRequest('logout?scope=local', { token, method: 'POST' }).catch(() => {});
      return json(res, 200, { user: null });
    }
    if (body.action === 'timezone') {
      if (!validTimezone(body.timezone)) throw new JournalError(400, 'Choose a valid IANA timezone.');
      const { token } = await requireJournalUser(req);
      const user = await authRequest('user', { token, method: 'PUT', body: { data: { timezone: body.timezone } } });
      return json(res, 200, { user: publicUser(user) });
    }
    if (body.action !== 'login') throw new JournalError(400, 'Invalid sign-in action.');
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new JournalError(400, 'Enter a valid email address.');
    if (typeof body.password !== 'string' || !body.password.length || body.password.length > 1024) {
      throw new JournalError(400, 'Enter your journal account password.');
    }
    // Sign in only: account creation is handled by the owner in Supabase.
    const session = await authRequest('token?grant_type=password', { method: 'POST', body: { email, password: body.password } });
    if (!session.access_token || !session.refresh_token || !session.user?.id) throw new JournalError(502, 'Invalid sign-in response.');
    sessionCookies(req, res, session);
    return json(res, 200, { user: publicUser(session.user) });
  } catch (error) {
    if (error.status === 401 && req.method === 'GET') sessionCookies(req, res, null);
    return json(res, error.status || 503, { error: error instanceof JournalError ? error.message : 'Sign-in service is unavailable. Please try again.' });
  }
}
