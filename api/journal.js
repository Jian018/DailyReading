import { isSameOrigin, json } from '../lib/auth.js';
import { JournalError, publicUser, requireJournalUser } from '../lib/journal-auth.js';
import { findEntry, journalDb } from '../lib/journal-storage.js';
import { reviewJournal, validateFeedback, validateJournal } from '../lib/journal.js';
import { db } from '../lib/storage.js';
import { journalDate, validDate } from '../journal-shared.js';

export default async function handler(req, res) {
  let savedEntry;
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' });
  if (req.method !== 'GET' && !isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  try {
    const { user, token } = await requireJournalUser(req);
    const timezone = publicUser(user).timezone;
    const query = new URL(req.url, 'http://localhost').searchParams;
    if (req.method === 'GET') {
      const date = query.get('date');
      if (date) {
        if (!validDate(date)) throw new JournalError(400, 'Invalid journal date.');
        return json(res, 200, { entry: await findEntry(token, date) });
      }
      const page = Number(query.get('page') || 0);
      const search = (query.get('search') || '').trim();
      const month = query.get('month') || journalDate(timezone).slice(0, 7);
      if (!Number.isInteger(page) || page < 0 || page > 100000 || search.length > 120 || !validDate(`${month}-01`)) throw new JournalError(400, 'Invalid history query.');
      // Pass search as an RPC argument; never interpolate text into PostgREST filters.
      const history = await journalDb(token, 'rpc/journal_history', { method: 'POST', body: { search_text: search, page_number: page, calendar_month: `${month}-01` } });
      return json(res, 200, history);
    }
    const body = req.body || {};
    const input = validateJournal(body, timezone);
    if (req.method === 'DELETE') {
      const result = await journalDb(token, 'rpc/journal_delete', { method: 'POST', body: { target_date: input.target_date, expected_updated_at: input.expected_updated_at } });
      if (!result) throw new JournalError(409, 'This entry changed on another device. Reload it before deleting.');
      return json(res, 200, { deleted: true });
    }
    if (!['save', 'review'].includes(body.action)) throw new JournalError(400, 'Invalid journal action.');
    if (body.action === 'review' && !body.original_text.trim()) throw new JournalError(400, 'Write a sentence before requesting a review.');
    const saved = await journalDb(token, 'rpc/journal_save', { method: 'POST', body: input });
    if (!saved) throw new JournalError(409, 'This entry changed on another device. Your local draft is safe. Reload the saved entry before merging your changes.');
    savedEntry = saved;
    if (body.action === 'save') return json(res, 200, { entry: saved });
    if (saved.review_status === 'reviewed' && saved.ai_feedback) {
      validateFeedback(saved.ai_feedback);
      return json(res, 200, { entry: saved, cached: true });
    }
    const limit = Math.max(1, Math.min(100, Number.parseInt(process.env.JOURNAL_DAILY_REVIEW_LIMIT, 10) || 5));
    const claim = await db('rpc/journal_claim_review', { method: 'POST', body: { owner_id: user.id, target_id: saved.id, expected_updated_at: saved.updated_at, review_limit: limit } });
    if (claim.action === 'limit') throw new JournalError(429, `You have used your ${limit} AI reviews in the last 24 hours. Your draft is saved.`);
    if (claim.action === 'busy') throw new JournalError(409, 'This journal is already being reviewed. Please wait and reload it.');
    if (claim.action !== 'claimed') throw new JournalError(409, 'This entry changed. Your draft is saved; reload it before reviewing.');
    try {
      const feedback = await reviewJournal(saved.original_text);
      const reviewed = await db('rpc/journal_finish_review', { method: 'POST', body: { owner_id: user.id, target_id: saved.id, attempt_id: claim.attempt_id, expected_updated_at: saved.updated_at, feedback } });
      if (!reviewed) throw new JournalError(409, 'The entry changed during review. The newer draft was preserved; reload it.');
      return json(res, 200, { entry: reviewed, cached: false });
    } finally {
      // No journal text is logged. Attempts count even on failure to cap spending.
      await db('rpc/journal_release_review', { method: 'POST', body: { owner_id: user.id, attempt_id: claim.attempt_id } }).catch(() => {});
    }
  } catch (error) {
    return json(res, error.status || 503, { error: error instanceof JournalError ? error.message : 'Journal service is unavailable. Your draft is safe; please try later.', ...(savedEntry ? { entry: savedEntry } : {}) });
  }
}
