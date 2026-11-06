function environment() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key) {
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are not configured.');
  }
  return { url, key };
}

export async function db(endpoint, { method = 'GET', body } = {}) {
  const { url, key } = environment();
  const response = await fetch(`${url}/rest/v1/${endpoint}`, {
    method,
    headers: {
      apikey: key,
      ...(key.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }),
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Prefer: 'return=representation'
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
