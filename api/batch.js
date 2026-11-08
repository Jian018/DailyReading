import { json } from '../lib/auth.js';
import { INITIAL_ARTICLES } from '../lib/initial-articles.js';
import { getBatch, getLatestBatch, seedInitialBatch } from '../lib/storage.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  if (req.query?.latest === '1') {
    try {
      const row = await getLatestBatch() || await seedInitialBatch(INITIAL_ARTICLES);
      return json(res, 200, { status: 'ready', batch: row.batch_no, articles: row.articles });
    } catch (error) {
      console.error('latest batch read:', error.message);
      return json(res, 503, { error: 'Article database is temporarily unavailable' });
    }
  }
  const number = Number(req.query?.number);
  if (!Number.isInteger(number) || number < 1 || number > 999) {
    return json(res, 400, { error: 'Article set must be between 1 and 999' });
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
