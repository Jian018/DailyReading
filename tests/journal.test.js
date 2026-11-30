import test from 'node:test';
import assert from 'node:assert/strict';
import { journalDate, validDate, validTimezone, wordCount } from '../journal-shared.js';
import { journalSchema, reviewJournal, validateFeedback, validateJournal } from '../lib/journal.js';
import handler from '../api/journal.js';
import authHandler from '../api/journal-auth.js';

const owner = '11111111-1111-4111-8111-111111111111';
const feedback = () => ({ journal_title: 'A small step', corrected_text: 'I went to work.', natural_text: 'I went to work.',
  chinese_translation: '我去上班了。', grammar_corrections: [{ original_text: 'I go to work yesterday.', corrected_text: 'I went to work yesterday.', error_type: 'Past tense', explanation_en: 'Use went for the past.', explanation_cn: '过去发生的事情使用过去式。', example_sentence: 'I went home yesterday.' }],
  vocabulary: [{ word: 'work', phonetic: '/wɜːk/', meaning_cn: '工作', example_sentence: 'I go to work.', example_translation_cn: '我去上班。' }], daily_learning_point: 'Use the past tense for yesterday. 昨天的事用过去式。', encouragement: 'Keep writing! 继续写吧！' });

function response(value, status = 200) {
  return { ok: status < 400, status, json: async () => value, text: async () => JSON.stringify(value) };
}
async function invoke(target, { method = 'GET', url = '/api/journal', body, cookie = 'scrollmind_journal_access=valid-user-token', origin = 'http://localhost:4173', host = 'localhost:4173' } = {}) {
  const result = { headers: {} };
  await target({ method, url, body, headers: { cookie, origin, host } }, {
    status(code) { result.status = code; }, setHeader(name, value) { result.headers[name] = value; },
    send(text) { result.body = JSON.parse(text); }
  });
  return result;
}

test('local dates cover Singapore midnight, DST, invalid timezones and leap days', () => {
  assert.equal(journalDate(undefined, new Date('2026-11-30T16:01:00Z')), '2026-12-01');
  assert.equal(journalDate('America/Los_Angeles', new Date('2026-11-30T01:00:00Z')), '2026-11-29');
  assert.equal(journalDate('America/New_York', new Date('2026-03-08T07:00:00Z')), '2026-03-08');
  assert.equal(journalDate('not/a-zone', new Date('2026-11-30T16:01:00Z')), '2026-12-01');
  assert.ok(validTimezone('Asia/Singapore'));
  assert.ok(!validTimezone('not/a-zone'));
  assert.ok(validDate('2024-02-29'));
  assert.ok(!validDate('2026-02-29'));
  assert.ok(!validDate('2026-13-01'));
  assert.equal(wordCount("I'm learning English. 今天写了一句。"), 3);
});

test('server input validation allows short/empty drafts but rejects invalid content and versions', () => {
  const input = { journal_date: '2020-01-01', original_text: 'Hi.', mood: null, updated_at: null };
  assert.equal(validateJournal(input, 'Asia/Singapore').new_text, 'Hi.');
  assert.equal(validateJournal({ ...input, original_text: '' }).new_text, '');
  for (const patch of [{ original_text: 'x'.repeat(3001) }, { mood: 6 }, { mood: '3' }, { updated_at: 'bad' }, { journal_date: '2999-01-01' }, { journal_date: '2026-02-30' }]) {
    assert.throws(() => validateJournal({ ...input, ...patch }, 'Asia/Singapore'), { status: 400 });
  }
});

test('AI feedback validation rejects extra fields, excess lessons, missing fields and bad nested types', () => {
  assert.deepEqual(validateFeedback(feedback()), feedback());
  assert.equal(journalSchema.additionalProperties, false);
  for (const value of [{ ...feedback(), secret: 'extra' }, { ...feedback(), grammar_corrections: Array(4).fill(feedback().grammar_corrections[0]) }, { ...feedback(), vocabulary: [null] }, { ...feedback(), encouragement: '' }, { ...feedback(), corrected_text: 123 }]) {
    assert.throws(() => validateFeedback(value), { status: 502 });
  }
});

test('Responses API handles structured feedback, refusals, incomplete responses and API failures', async t => {
  const original = globalThis.fetch;
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-only';
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/responses');
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      assert.equal(body.text.format.strict, true);
      assert.equal(body.text.format.type, 'json_schema');
      assert.equal(body.input[1].content, 'I go to work yesterday.');
      return response({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(feedback()) }] }] });
    };
    assert.equal((await reviewJournal('I go to work yesterday.')).journal_title, 'A small step');
    for (const [label, payload, statusCode, expected] of [
      ['refusal', { status: 'completed', output: [{ content: [{ type: 'refusal', refusal: 'No' }] }] }, 200, 422],
      ['incomplete', { status: 'incomplete' }, 200, 502],
      ['invalid JSON', { status: 'completed', output_text: 'not JSON' }, 200, 502],
      ['invalid schema', { status: 'completed', output_text: '{}' }, 200, 502],
      ['provider limit', {}, 429, 429], ['provider failure', {}, 500, 502]
    ]) await t.test(label, async () => {
      globalThis.fetch = async () => response(payload, statusCode);
      await assert.rejects(reviewJournal('Hi.'), { status: expected });
    });
  } finally { globalThis.fetch = original; if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key; }
});

test('journal routes authenticate owners, save drafts, cache reviews and preserve drafts on errors', async t => {
  const originalFetch = globalThis.fetch;
  const oldEnv = { ...process.env };
  Object.assign(process.env, { SUPABASE_URL: 'https://journal-test.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', SUPABASE_SECRET_KEY: 'sb_secret_test', OPENAI_API_KEY: 'test', JOURNAL_DAILY_REVIEW_LIMIT: '5' });
  const draft = { id: '22222222-2222-4222-8222-222222222222', user_id: owner, journal_date: '2020-01-01', original_text: 'Hi.', mood: null, updated_at: '2026-11-30T01:02:03.123456+00:00', review_status: 'draft', ai_feedback: null };
  const input = { action: 'save', journal_date: '2020-01-01', original_text: 'Hi.', mood: null, updated_at: null };
  let claim = 'claimed'; let cached = false; let apiCalls = 0; let aiFailure = false; let saveConflict = false; let finished = true;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.includes('/auth/v1/user')) {
      if (options.headers.Authorization !== 'Bearer valid-user-token') return response({}, 401);
      return response({ id: owner, email: 'test@example.com', user_metadata: { timezone: 'Asia/Singapore' } });
    }
    if (url.includes('/rest/v1/')) {
      const body = options.body ? JSON.parse(options.body) : {};
      if (!url.includes('journal_claim_review') && !url.includes('journal_finish_review') && !url.includes('journal_release_review')) {
        assert.equal(options.headers.Authorization, 'Bearer valid-user-token', 'private CRUD uses a user JWT so RLS applies');
        assert.equal(options.headers.apikey, 'sb_publishable_test');
      }
      if (url.includes('journal_save')) {
        assert.equal(body.owner_id, undefined);
        return response(saveConflict ? null : { ...draft, ...(cached ? { review_status: 'reviewed', ai_feedback: feedback() } : {}) });
      }
      if (url.includes('journal_claim_review')) { assert.equal(body.owner_id, owner); assert.equal(body.review_limit, 5); return response({ action: claim, attempt_id: 'attempt' }); }
      if (url.includes('journal_finish_review')) return response(finished ? { ...draft, corrected_text: feedback().corrected_text, ai_feedback: feedback(), review_status: 'reviewed' } : null);
      if (url.includes('journal_release_review')) return response(null);
      if (url.includes('journal_delete')) return response(true);
      if (url.includes('journal_history')) return response({ entries: [], stats: { journals: 0 }, calendar_dates: [] });
      return response([draft]);
    }
    if (url.includes('api.openai.com')) { apiCalls++; return response(aiFailure ? {} : { status: 'completed', output_text: JSON.stringify(feedback()) }, aiFailure ? 500 : 200); }
    throw new Error('Unexpected URL');
  };
  try {
    await t.test('unsigned and invalid sessions cannot read private records', async () => {
      assert.equal((await invoke(handler, { cookie: '' })).status, 401);
      assert.equal((await invoke(handler, { cookie: 'scrollmind_journal_access=forged' })).status, 401);
    });
    await t.test('cross-origin mutations fail before auth or AI', async () => {
      const count = calls.length;
      assert.equal((await invoke(handler, { method: 'POST', body: input, origin: 'https://other.example' })).status, 403);
      assert.equal(calls.length, count);
    });
    await t.test('create/save draft and fetch by date', async () => {
      assert.equal((await invoke(handler, { method: 'POST', body: { ...input, user_id: 'attacker-supplied' } })).body.entry.user_id, owner);
      assert.equal((await invoke(handler, { url: '/api/journal?date=2020-01-01' })).body.entry.original_text, 'Hi.');
    });
    await t.test('AI review keeps original and unchanged journal uses cached feedback', async () => {
      const reviewed = await invoke(handler, { method: 'POST', body: { ...input, action: 'review' } });
      assert.equal(reviewed.body.entry.original_text, 'Hi.');
      assert.equal(reviewed.body.entry.review_status, 'reviewed');
      assert.equal(apiCalls, 1);
      cached = true;
      assert.equal((await invoke(handler, { method: 'POST', body: { ...input, action: 'review' } })).body.cached, true);
      assert.equal(apiCalls, 1); cached = false;
    });
    await t.test('quota, concurrent review and provider failure preserve saved draft', async () => {
      for (const [action, expected] of [['limit', 429], ['busy', 409]]) {
        claim = action;
        const result = await invoke(handler, { method: 'POST', body: { ...input, action: 'review' } });
        assert.equal(result.status, expected); assert.equal(result.body.entry.original_text, 'Hi.');
      }
      claim = 'claimed'; aiFailure = true;
      const result = await invoke(handler, { method: 'POST', body: { ...input, action: 'review' } });
      assert.equal(result.status, 502); assert.equal(result.body.entry.review_status, 'draft');
      assert.ok(calls.at(-1).url.includes('journal_release_review')); aiFailure = false;
    });
    await t.test('stale save and changes during review are rejected', async () => {
      saveConflict = true;
      assert.equal((await invoke(handler, { method: 'POST', body: input })).status, 409);
      saveConflict = false; finished = false;
      assert.equal((await invoke(handler, { method: 'POST', body: { ...input, action: 'review' } })).status, 409);
      finished = true;
    });
    await t.test('history filters are RPC arguments; delete uses authenticated version', async () => {
      assert.equal((await invoke(handler, { url: '/api/journal?month=2026-11&search=%25%27%22' })).status, 200);
      assert.equal((await invoke(handler, { method: 'DELETE', body: { ...input, updated_at: draft.updated_at } })).body.deleted, true);
      assert.equal((await invoke(handler, { url: '/api/journal?date=invalid' })).status, 400);
      assert.equal((await invoke(handler, { method: 'POST', body: { ...input, original_text: 'x'.repeat(3001) } })).status, 400);
    });
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
    Object.assign(process.env, oldEnv);
  }
});

test('password sign-in uses Supabase sessions, private cookies and refresh without sending email', async () => {
  const originalFetch = globalThis.fetch; const oldEnv = { ...process.env };
  Object.assign(process.env, { SUPABASE_URL: 'https://journal-test.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' });
  const authUser = { id: owner, email: 'test@example.com', user_metadata: {} };
  const session = { access_token: 'new-token', refresh_token: 'new-refresh', expires_in: 3600, user: authUser };
  const requests = [];
  let providerStatus = 200;
  let invalidSession = false;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    assert.equal(options.headers.apikey, 'sb_publishable_test');
    if (url.includes('grant_type=password')) {
      assert.deepEqual(JSON.parse(options.body), { email: 'test@example.com', password: 'test-only-password' });
      return response(invalidSession ? {} : session, providerStatus);
    }
    if (url.includes('grant_type=refresh_token')) return response(session);
    if (url.endsWith('/user')) return response(authUser);
    return response({});
  };
  try {
    const login = { action: 'login', email: 'test@example.com', password: 'test-only-password' };
    const verified = await invoke(authHandler, { method: 'POST', body: login });
    assert.equal(verified.body.user.timezone, 'Asia/Singapore');
    assert.equal(verified.body.access_token, undefined);
    assert.equal(verified.body.refresh_token, undefined);
    assert.equal(verified.body.password, undefined);
    assert.match(verified.headers['Set-Cookie'][0], /HttpOnly; SameSite=Strict/);
    const secure = await invoke(authHandler, { method: 'POST', body: login, origin: 'https://read.example.com', host: 'read.example.com' });
    assert.match(secure.headers['Set-Cookie'][0], /HttpOnly; Secure; SameSite=Strict/);
    for (const patch of [{ password: '' }, { password: null }, { password: 'x'.repeat(1025) }, { email: 'invalid' }, { action: 'send' }, { action: 'verify' }, { action: 'signup' }]) {
      const count = requests.length;
      assert.equal((await invoke(authHandler, { method: 'POST', body: { ...login, ...patch } })).status, 400);
      assert.equal(requests.length, count, 'invalid login and removed signup/OTP actions never reach Supabase');
    }
    assert.equal((await invoke(authHandler, { method: 'POST', body: login, origin: 'https://other.example.com' })).status, 403);
    for (const [statusCode, expected] of [[400, 401], [429, 429], [500, 503]]) {
      providerStatus = statusCode;
      const denied = await invoke(authHandler, { method: 'POST', body: login });
      assert.equal(denied.status, expected);
      assert.equal(denied.headers['Set-Cookie'], undefined);
      assert.ok(!JSON.stringify(denied.body).includes('test-only-password'));
    }
    providerStatus = 200; invalidSession = true;
    assert.equal((await invoke(authHandler, { method: 'POST', body: login })).status, 502);
    invalidSession = false;
    const refreshed = await invoke(authHandler, { cookie: 'scrollmind_journal_refresh=old-refresh' });
    assert.equal(refreshed.body.user.id, owner);
    assert.equal(refreshed.headers['Set-Cookie'].length, 2);
    assert.equal((await invoke(authHandler, { method: 'POST', body: { action: 'timezone', timezone: 'bad/zone' } })).status, 400);
    const logout = await invoke(authHandler, { method: 'POST', body: { action: 'logout' } });
    assert.match(logout.headers['Set-Cookie'][0], /Max-Age=0/);
    assert.ok(requests.every(request => !/\/otp|\/verify|\/signup/.test(request.url)));
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
    Object.assign(process.env, oldEnv);
  }
});
