import { createHash, randomUUID } from 'node:crypto';
import { isSameOrigin, json } from '../lib/auth.js';
import { JournalError, requireJournalUser } from '../lib/journal-auth.js';
import { db } from '../lib/storage.js';
import { analysisRequest, normalizeAssessment, parseTarget, validateWav } from '../lib/pronunciation.js';
import { MAX_AUDIO_REQUEST_BYTES } from '../pronunciation-shared.js';

const sha = text => createHash('sha256').update(text).digest('hex');
const demoSettings = { model: 'gpt-4o-mini-tts', voice: 'coral', response_format: 'mp3',
  instructions: 'Read the supplied English text verbatim in a clear, natural General American accent, at a comfortable pace.' };

async function openai(path, key, body, userId, timeout = 55_000) {
  const response = await fetch(`https://api.openai.com/v1/${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'OpenAI-Safety-Identifier': sha(userId) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw new JournalError(response.status === 429 ? 429 : 502, 'OpenAI audio service is unavailable right now. Please try again.');
  return response;
}

async function quota(userId, operation) {
  if (await db('rpc/pronunciation_claim', { method: 'POST', body: { owner_id: userId, op: operation } }) !== true) {
    throw new JournalError(429, 'Pronunciation usage limit reached. Please try again later.');
  }
}

async function demonstration(target, userId, key) {
  const input = target.wordId ? target.words[0].text : target.reference;
  const settings = { ...demoSettings, input };
  const cacheKey = sha(JSON.stringify(settings));
  const lease = randomUUID();
  const endpoint = `pronunciation_demo_cache?cache_key=eq.${cacheKey}&lease=eq.${lease}`;
  const claim = await db('rpc/pronunciation_claim_demo', { method: 'POST', body: { key: cacheKey, lease_id: lease } });
  if (claim?.status === 'cached') return claim.audio;
  if (claim?.status !== 'claimed') throw new JournalError(409, 'This demo is being prepared. Try again shortly.');
  try {
    await quota(userId, 'demo');
    const response = await openai('audio/speech', key, settings, userId);
    const audio = Buffer.from(await response.arrayBuffer()).toString('base64');
    if (!audio || audio.length > 800_000) throw new JournalError(502, 'The example audio could not be generated.');
    await db(endpoint, { method: 'PATCH', body: { audio, lease: null, updated_at: new Date().toISOString() }, prefer: 'return=minimal' });
    return audio;
  } catch (error) {
    await db(endpoint, { method: 'DELETE', prefer: 'return=minimal' }).catch(() => {});
    throw error;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!isSameOrigin(req)) return json(res, 403, { error: 'Invalid origin' });
  if (Number(req.headers['content-length']) > MAX_AUDIO_REQUEST_BYTES) return json(res, 413, { error: 'Recording upload is too large.' });
  try {
    const { user } = await requireJournalUser(req);
    const body = req.body || {};
    const { action } = body;
    if (!['realtime', 'analyze', 'demo'].includes(action)) throw new JournalError(400, 'Invalid pronunciation action.');
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new JournalError(503, 'Pronunciation audio is not configured on the server.');
    if (action === 'realtime') {
      if (typeof body.sdp !== 'string' || !body.sdp.startsWith('v=0') || body.sdp.length > 16_000) {
        throw new JournalError(400, 'Invalid Realtime connection offer.');
      }
      await quota(user.id, action);
      const response = await openai('realtime/client_secrets', key, { expires_after: { anchor: 'created_at', seconds: 30 }, session: {
        type: 'transcription', audio: { input: { transcription: { model: 'gpt-live-transcribe' }, turn_detection: null } }
      } }, user.id, 15_000);
      const { value } = await response.json();
      if (typeof value !== 'string' || !value) throw new JournalError(502, 'Realtime transcription could not start.');
      // Exchange the offer with the temporary credential on the server. Each quota claim can open only one call.
      const setup = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST', headers: { Authorization: `Bearer ${value}`, 'Content-Type': 'application/sdp' },
        body: body.sdp, signal: AbortSignal.timeout(15_000)
      });
      if (!setup.ok) throw new JournalError(setup.status === 429 ? 429 : 502, 'Realtime transcription could not connect. Try again shortly.');
      return json(res, 200, { sdp: await setup.text() });
    }

    const target = parseTarget(body);
    if (action === 'demo') return json(res, 200, { audio: await demonstration(target, user.id, key) });
    if (typeof body.transcript !== 'string' || body.transcript.length > 1500) throw new JournalError(400, 'Invalid captured transcript.');
    const audibleSignal = validateWav(body.audio);
    if (!audibleSignal) return json(res, 200, normalizeAssessment(null, target));
    await quota(user.id, action);
    const response = await openai('chat/completions', key, analysisRequest(target, body.transcript, body.audio), user.id);
    const result = (await response.json()).choices?.[0];
    let assessment;
    if (result?.finish_reason === 'stop') {
      try { assessment = JSON.parse(result.message.content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
      catch { /* Incomplete or malformed observations remain uncertain. */ }
    }
    return json(res, 200, normalizeAssessment(assessment, target));
  } catch (error) {
    return json(res, error instanceof JournalError ? error.status : 503, { error: error instanceof JournalError ? error.message : 'Pronunciation service is temporarily unavailable. Try again shortly.' });
  }
}
