import { checkPassword, clearSession, isAdmin, isSameOrigin, json, setSession } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method === 'GET') return json(res, 200, { admin: isAdmin(req) });
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  if (req.body?.action === 'logout') {
    clearSession(res);
    return json(res, 200, { admin: false });
  }
  try {
    if (!checkPassword(req.body?.password)) return json(res, 401, { error: 'Incorrect admin password' });
    setSession(res);
    return json(res, 200, { admin: true });
  } catch (error) {
    console.error('auth configuration:', error.message);
    return json(res, 503, { error: 'Admin authentication is not configured yet' });
  }
}
