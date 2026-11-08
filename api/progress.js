import { isSameOrigin, json } from '../lib/auth.js';
import { getBatch, getReadProgress, markArticleRead } from '../lib/storage.js';

function validBatch(number) {
  return Number.isInteger(number) && number >= 1 && number <= 999;
}

export default async function handler(req, res) {
  const batch = Number(req.method === 'GET' ? req.query?.batch : req.body?.batch);
  if (!validBatch(batch)) return json(res, 400, { error: 'Invalid article set' });

  try {
    if (req.method === 'GET') {
      return json(res, 200, { batch, read: await getReadProgress(batch) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    if (!isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });

    const articleId = String(req.body?.articleId || '');
    const current = await getBatch(batch);
    const validArticle = current?.status === 'ready' && Array.isArray(current.articles) &&
      current.articles.some(article => article.id === articleId);
    if (!validArticle) return json(res, 400, { error: 'Article is not in the current set' });

    const read = await markArticleRead(batch, articleId);
    return json(res, 200, { batch, read });
  } catch (error) {
    console.error('progress:', error.message);
    return json(res, 503, { error: 'Reading progress database is temporarily unavailable' });
  }
}
