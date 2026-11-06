import { json } from '../lib/auth.js';
import { getBatch } from '../lib/storage.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const number = Number(req.query?.number);
  if (!Number.isInteger(number) || number < 2 || number > 999) {
    return json(res, 400, { error: 'Batch number must be between 2 and 999' });
  }
  try {
    const row = await getBatch(number);
    if (!row) return json(res, 404, { status: 'not_found' });
    if (row.status !== 'ready') return json(res, 202, { status: 'generating' });
    return json(res, 200, { status: 'ready', batch: row.batch_no, articles: row.articles });
  } catch (error) {
    console.error('batch read:', error.message);
    return json(res, 503, { error: 'Article database is temporarily unavailable' });
  }
}
