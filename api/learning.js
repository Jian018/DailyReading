import { isSameOrigin, json } from '../lib/auth.js';
import { JournalError, requireJournalUser } from '../lib/journal-auth.js';
import { journalDb } from '../lib/journal-storage.js';
import { getBatch } from '../lib/storage.js';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const articles = 'scrollmind_custom_articles';
const history = 'scrollmind_learning_history';
const summary = 'id,article_id,batch_no,title,reading_seconds,pronunciation_completed,completed_at';

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' });
  if (req.method === 'POST' && !isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  try {
    const { token, user } = await requireJournalUser(req);
    if (req.method === 'GET') {
      if (uuid(req.query?.id)) {
        const records = await journalDb(token, history + '?id=eq.' + req.query.id + '&select=*');
        return records.length ? json(res, 200, { record: records[0] }) : json(res, 404, { error: 'Learning record not found.' });
      }
      const [drafts, records] = await Promise.all([
        journalDb(token, articles + '?select=id,title,content,draft,updated_at&order=updated_at.desc&limit=100'),
        journalDb(token, history + '?select=' + summary + '&order=completed_at.desc,id.desc&limit=200')
      ]);
      return json(res, 200, { articles: drafts, history: records });
    }
    const { action, id, title, content, draft, record } = req.body || {};
    if (!uuid(id)) throw new JournalError(400, 'Invalid article or reading ID.');
    if (action === 'draft') {
      if (typeof title !== 'string' || title.length > 160 || typeof content !== 'string' || content.length > 16000 ||
          typeof draft !== 'boolean' || (!draft && !content.trim())) throw new JournalError(400, 'Enter article content before reading.');
      const rows = await journalDb(token, articles + '?on_conflict=user_id,id&select=id,title,content,draft,updated_at', {
        method: 'POST', body: { user_id: user.id, id, title, content, draft, updated_at: new Date().toISOString() },
        prefer: 'resolution=merge-duplicates,return=representation'
      });
      return json(res, 200, { article: rows[0] });
    }
    if (action === 'delete') {
      await journalDb(token, articles + '?id=eq.' + id, { method: 'DELETE', prefer: 'return=minimal' });
      return json(res, 200, { removed: true });
    }
    if (action !== 'complete' || !record || typeof record.article_id !== 'string' || record.article_id.length > 80 ||
        !Number.isInteger(record.reading_seconds) || record.reading_seconds < 0 || record.reading_seconds > 86400 ||
        typeof record.pronunciation_completed !== 'boolean' || !record.payload || Array.isArray(record.payload) ||
        typeof record.payload !== 'object' || Buffer.byteLength(JSON.stringify(record.payload)) > 1300000) {
      throw new JournalError(400, 'Invalid learning record.');
    }
    const existing = await journalDb(token, history + '?id=eq.' + id + '&select=' + summary);
    if (existing[0]) return json(res, 200, { record: existing[0] });
    let savedTitle;
    if (record.batch_no === null && uuid(record.article_id)) {
      const rows = await journalDb(token, articles + '?id=eq.' + record.article_id + '&select=title,content');
      if (!rows[0]?.content.trim()) throw new JournalError(404, 'Custom article not found.');
      savedTitle = rows[0].title.trim() || 'Untitled Article';
      const snapshot = record.payload.articleBody;
      if (typeof snapshot !== 'string' || !snapshot.trim() || snapshot.length > 16000) record.payload.articleBody = rows[0].content;
      if (typeof record.title === 'string' && record.title.trim().length <= 160 && record.title.trim()) savedTitle = record.title.trim();
    } else if (Number.isInteger(record.batch_no) && record.batch_no >= 1 && record.batch_no <= 999) {
      const batch = await getBatch(record.batch_no);
      savedTitle = batch?.articles?.find(article => article.id === record.article_id)?.title;
    }
    if (!savedTitle) throw new JournalError(404, 'Article not found.');
    const safe = { user_id: user.id, id, article_id: record.article_id, batch_no: record.batch_no, title: savedTitle,
      reading_seconds: record.reading_seconds, pronunciation_completed: record.pronunciation_completed, payload: record.payload };
    const rows = await journalDb(token, history + '?on_conflict=user_id,id&select=' + summary, {
      method: 'POST', body: safe, prefer: 'resolution=ignore-duplicates,return=representation'
    });
    const saved = rows[0] || (await journalDb(token, history + '?id=eq.' + id + '&select=' + summary))[0];
    return json(res, 200, { record: saved });
  } catch (error) {
    return json(res, error instanceof JournalError ? error.status : 503,
      { error: error instanceof JournalError && error.status < 500 ? error.message : '学习记录暂时无法同步，请稍后重试。' });
  }
}
