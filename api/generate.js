import { isAdmin, isSameOrigin, json } from '../lib/auth.js';
import { claimBatch, getBatch, publishBatch } from '../lib/storage.js';
import { INITIAL_ARTICLES } from '../lib/initial-articles.js';
import { generateThirty } from '../lib/generator.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  if (!isAdmin(req)) return json(res, 401, { error: 'Admin sign-in required' });
  const next = Number(req.body?.nextBatch);
  const MAX = Math.min(999, Math.max(2, Number(process.env.MAX_BATCH_NUMBER) || 999));
  if (!Number.isInteger(next) || next < 2 || next > MAX) return json(res, 400, { error: 'Invalid batch number or maximum reached' });

  try {
    const prior = await getBatch(next - 1) || (next === 2 ? { status: 'ready', articles: INITIAL_ARTICLES } : null);
    if (!prior || prior.status !== 'ready') return json(res, 409, { error: 'Previous batch is not ready' });
    const claimed = await claimBatch(next);
    if (!claimed) throw new Error('Missing database claim response');
    if (claimed.action === 'ready') return json(res, 200, { status: 'ready', batch: next });
    if (claimed.action === 'working') return json(res, 202, { status: 'generating', batch: next });
    if (claimed.action === 'daily_limit') return json(res, 429, { error: 'Daily AI generation limit reached. Try again tomorrow.' });
    if (claimed.action !== 'claimed' || !claimed.lease_id) throw new Error('Unexpected database claim response');
    const articles = await generateThirty(next, (prior.articles || []).map(a => a.title));
    const saved = await publishBatch(next, claimed.lease_id, articles);
    if (!saved) throw new Error('Batch lease was lost before saving.');
    return json(res, 200, { status: 'ready', batch: next, articles: 30 });
  } catch (error) {
    console.error('generation:', error.message);
    return json(res, 503, { error: 'AI generation failed. No incomplete articles were published. Retry after the recovery period, or check Vercel logs.' });
  }
}
