function environment() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key) {
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are not configured.');
  }
  return { url, key };
}

export async function db(endpoint, { method = 'GET', body, prefer = 'return=representation' } = {}) {
  const { url, key } = environment();
  const response = await fetch(`${url}/rest/v1/${endpoint}`, {
    method,
    headers: {
      apikey: key,
      ...(key.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }),
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Prefer: prefer
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`Database HTTP ${response.status}: ${JSON.stringify(data).slice(0, 400)}`);
  return data;
}

export async function getBatch(number) {
  const rows = await db(`scrollmind_batches?batch_no=eq.${Number(number)}&select=batch_no,status,articles,created_at`);
  return rows?.[0] || null;
}

export async function getLatestBatch() {
  const rows = await db('scrollmind_batches?status=eq.ready&select=batch_no,status,articles,created_at&order=batch_no.desc&limit=1');
  return rows?.[0] || null;
}

export async function seedInitialBatch(articles) {
  const rows = await db('scrollmind_batches?on_conflict=batch_no', {
    method: 'POST',
    body: { batch_no: 1, status: 'ready', articles },
    prefer: 'resolution=ignore-duplicates,return=representation'
  });
  return rows?.[0] || getBatch(1);
}

export async function getReadProgress(number) {
  const rows = await db(`scrollmind_read_progress?batch_no=eq.${Number(number)}&select=article_id&order=completed_at.asc`);
  return (rows || []).map(row => row.article_id);
}

export async function markArticleRead(number, articleId) {
  await db('scrollmind_read_progress?on_conflict=batch_no,article_id', {
    method: 'POST',
    body: { batch_no: Number(number), article_id: articleId },
    prefer: 'resolution=ignore-duplicates,return=minimal'
  });
  return getReadProgress(number);
}

export async function claimBatch(number) {
  const rows = await db('rpc/scrollmind_claim_batch', { method: 'POST', body: { target_no: number } });
  return rows?.[0] || null;
}

export async function publishBatch(number, leaseId, articles) {
  const rows = await db('rpc/scrollmind_publish_batch', {
    method: 'POST', body: { target_no: number, target_lease: leaseId, new_articles: articles }
  });
  return rows === true || rows === 'true';
}
