import test from 'node:test';
import assert from 'node:assert/strict';
import { isSameOrigin, isAdmin, setSession, checkPassword } from '../lib/auth.js';
import { generateThirty } from '../lib/generator.js';

const oldEnv = { ...process.env };

test('admin session is signed; same-origin POST is required', () => {
  process.env.ADMIN_PASSWORD = 'never-use-this-in-production-1234';
  process.env.SESSION_SECRET = 'some-very-long-random-session-secret-not-real';
  let cookie;
  setSession({ setHeader: (_header, value) => { cookie = value; } });
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(isAdmin({ headers: { cookie: cookie.split(';')[0] } }));
  assert.ok(!isAdmin({ headers: { cookie: cookie.split(';')[0].replace(/.$/, 'A') } }));
  assert.ok(checkPassword('never-use-this-in-production-1234'));
  assert.ok(!checkPassword('incorrect'));
  assert.ok(isSameOrigin({ headers: { origin: 'https://read.example.com', host: 'read.example.com' } }));
  assert.ok(!isSameOrigin({ headers: { origin: 'https://evil.example.com', host: 'read.example.com' } }));
});

test('AI batch generator enforces 30 articles, 6 per category, 4 words, 2 quizzes', async () => {
  process.env.OPENAI_API_KEY = 'test-placeholder';
  process.env.OPENAI_MODEL = 'gpt-5.4-mini';
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const categories = ['technology', 'psychology', 'business', 'science', 'growth'];
  const articleBody = Array.from({length: 155}, (_, i) => ['Reading', 'can', 'teach', 'useful', 'ideas', 'when', 'people', 'reflect', 'on', 'examples'][i % 10]).join(' ') + '.\n\n' + 'Daily life offers useful examples of how ideas work.';
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, 'Bearer test-placeholder');
    const request = JSON.parse(options.body);
    assert.equal(request.text.format.type, 'json_schema');
    calls++;
    const articles = Object.fromEntries(categories.map(c => [c, [0,1].map(i => ({
      title: `Interesting topic ${calls} ${c} ${i}`, subtitle: 'A practical way to think about everyday ideas.', body: articleBody,
      vocab: [{term:'reading',meaning:'阅读'}, {term:'reflect',meaning:'反思'}, {term:'examples',meaning:'例子'}, {term:'ideas',meaning:'观点'}],
      quiz: [{q:'What is the main idea?',options:['Practice helps','Reading harms','Stop learning'],correct:0,reason:'Examples help people understand.'},{q:'What can we do?',options:['Ignore ideas','Reflect on examples','Avoid reading'],correct:1,reason:'Reflection supports learning.'}]
    }))]));
    return { ok: true, status: 200, json: async () => ({status:'completed', output_text: JSON.stringify(articles)}) };
  };
  try {
    const articles = await generateThirty(2, ['Original title']);
    assert.equal(articles.length, 30);
    assert.equal(calls, 3);
    assert.equal(new Set(articles.map(a => a.id)).size, 30);
    assert.equal(articles[0].id, 'batch-002-01');
    for (const cat of categories) assert.equal(articles.filter(a => a.category === cat).length, 6);
    assert.equal(Object.keys(articles[0].vocab).length, 4);
    assert.equal(articles[0].quiz.length, 2);
    assert.ok(articles[0].source.url.startsWith('https://'));
  } finally {
    globalThis.fetch = originalFetch;
    Object.assign(process.env, oldEnv);
  }
});
