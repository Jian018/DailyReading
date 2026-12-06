import { authEnvironment, JournalError } from './journal-auth.js';

export async function journalDb(token, endpoint, { method = 'GET', body, prefer = 'return=representation' } = {}) {
  const { url, key } = authEnvironment();
  const response = await fetch(`${url}/rest/v1/${endpoint}`, {
    method, headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: prefer },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new JournalError(503, 'Journal database is unavailable. Your local draft is safe.');
  return data;
}

export async function findEntry(token, date) {
  const rows = await journalDb(token, `journal_entries?journal_date=eq.${date}&select=*`);
  return rows?.[0] || null;
}
