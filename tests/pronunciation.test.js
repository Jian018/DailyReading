import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/pronunciation.js';
import { analysisRequest, FEATURES, normalizeAssessment, parseTarget, validateWav } from '../lib/pronunciation.js';
import { alignTranscript, articleSentences, words } from '../pronunciation-shared.js';

test('sentence and occurrence IDs are stable and repeated words remain distinct', () => {
  const [first, second] = articleSentences('Think, think again.\n\nThink again.');
  assert.deepEqual([first.id, second.id], ['s1', 's2']);
  assert.deepEqual(first.words.map(word => word.id), ['s1-1', 's1-2', 's1-3']);
  const aligned = alignTranscript(first.words, words('Think again.', 'spoken'));
  assert.equal(aligned.spoken[0].kind, 'ambiguous');
  assert.equal(aligned.spoken[1].expectedId, 's1-3');
  assert.equal(aligned.differs, true);
  assert.deepEqual(alignTranscript(second.words, words('Think think again.', 'spoken')).possibleRepeats, ['think']);
  assert.equal(alignTranscript(second.words, words('Sink again.', 'spoken')).spoken[0].kind, 'substitute');
});

test('audio results require supporting observations, known occurrence IDs and the expected dimensions', () => {
  const target = parseTarget({ sentenceId: 's2', reference: 'Ship, ship!' });
  const pass = { status: 'pass', evidence: 'A clear final release is audible.' };
  const issue = { status: 'issue', ipa: '/ʃɪp/', syllables: 'ship', stress: 'one syllable',
    evidence: 'The second vowel stays noticeably longer and tenser.', correctionZh: '放松并缩短元音。', correctionEn: 'Relax and shorten the vowel.' };
  const raw = { audioUsable: true, words: [{ id: 's2-1', ...pass }, { id: 's2-2', ...issue }],
    features: Object.fromEntries(FEATURES.map(key => [key, pass])) };
  assert.equal(normalizeAssessment(raw, target).status, 'issue');
  assert.deepEqual(normalizeAssessment(raw, target).words.map(word => word.status), ['pass', 'issue']);
  raw.words[1].evidence = '';
  assert.equal(normalizeAssessment(raw, target).status, 'uncertain');
  raw.words.push({ id: 's2-1', ...pass });
  assert.equal(normalizeAssessment(raw, target).words[0].status, 'uncertain');
  raw.audioUsable = false;
  assert.equal(normalizeAssessment(raw, target).status, 'uncertain');
});

test('audio model receives unchanged ASR text and a separate original-audio input', () => {
  const target = parseTarget({ sentenceId: 's2', reference: 'Think and think.', wordId: 's2-3' });
  const payload = analysisRequest(target, 'Sink.', 'audio-fixture-placeholder');
  const [context, audio] = payload.messages[1].content;
  assert.equal(payload.model, 'gpt-audio-1.5');
  assert.equal(payload.store, false);
  assert.deepEqual(JSON.parse(context.text), { sentenceId: 's2', reference: 'Think and think.', isolatedWordId: 's2-3',
    transcript: 'Sink.', occurrences: [{ id: 's2-3', text: 'think' }] });
  assert.deepEqual(audio, { type: 'input_audio', input_audio: { data: 'audio-fixture-placeholder', format: 'wav' } });
  assert.throws(() => validateWav(Buffer.from('This is text.').toString('base64')), /record/i);
  assert.throws(() => parseTarget({ sentenceId: 's2', reference: 'Think.', wordId: 's2-2' }), /occurrence/i);
});

test('pronunciation rejects unsigned and cross-origin requests before reaching paid services', async () => {
  function request(origin) {
    const req = { method: 'POST', headers: { origin, host: 'localhost' }, body: { action: 'realtime' } };
    const res = { status(code) { this.code = code; }, setHeader() {}, send() {} };
    return handler(req, res).then(() => res.code);
  }
  assert.equal(await request('http://localhost'), 401);
  assert.equal(await request('https://example.com'), 403);
});
