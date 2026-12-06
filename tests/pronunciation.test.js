import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../api/pronunciation.js';
import { PronunciationCapture } from '../pronunciation-audio.js';
import { analysisRequest, FEATURES, normalizeAssessment, parseTarget, validateWav } from '../lib/pronunciation.js';
import { alignTranscript, articleSentences, locateSentences, WAV_RATE, words } from '../pronunciation-shared.js';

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

test('continuous speech matches references without making up sentence audio boundaries', () => {
  const sentences = articleSentences('The blue car moved. Birds sang happily. The gate closed.');
  const turns = [{ start: 1, end: 5, transcript: 'The blue car moved. Birds' },
    { start: 15, end: 17, transcript: 'sang happily.', transcriptionSource: 'recording' }];
  const located = locateSentences(sentences, turns);
  assert.deepEqual(located.map(clip => [clip.target.id, clip.start, clip.end, clip.mixed, clip.transcriptionSource]),
    [['s1', 1, 5, true, 'live'], ['s2', 1, 17, true, 'recording']]);
  assert.equal(located[1].transcript, 'Birds sang happily');
  assert.equal(located[1].fullTranscript, 'The blue car moved. Birds sang happily.');
  assert.deepEqual(locateSentences(articleSentences('One fish. One fish.'), [{ start: 0, end: 2, transcript: 'One fish.' }]), []);
});

test('Realtime completion is keyed to the correct committed item and replaces its partial text', () => {
  const capture = new PronunciationCapture({});
  const first = { transcript: '' }, second = { transcript: '' };
  capture.turns.push(first, second);
  capture.pending.push(first, second);
  const emit = fields => capture.handleEvent({ data: JSON.stringify(fields) });
  const completed = (item_id, transcript) => emit({ type: 'conversation.item.input_audio_transcription.completed', item_id, transcript });
  emit({ type: 'input_audio_buffer.committed', item_id: 'a' });
  completed('b', 'Second.');
  emit({ type: 'input_audio_buffer.committed', item_id: 'b', previous_item_id: 'a' });
  for (let repeat = 0; repeat < 2; repeat++) emit({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'a', event_id: 'delta-a', delta: 'Fir' });
  assert.equal(capture.transcript(), 'Fir Second.');
  completed('a', 'First.');
  assert.equal(capture.transcript(), 'First. Second.');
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

function wavFixture(audible) {
  const audio = Buffer.alloc(44 + WAV_RATE);
  audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8); audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(WAV_RATE, 24); audio.writeUInt32LE(WAV_RATE * 2, 28);
  audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34);
  audio.write('data', 36); audio.writeUInt32LE(audio.length - 44, 40);
  if (audible) audio.writeInt16LE(200, 44);
  return audio;
}

test('a missing realtime transcript falls back to the recorded WAV and keeps pronunciation assessment independent', async t => {
  const speech = process.env.PRONUNCIATION_TEST_WAV ? readFileSync(process.env.PRONUNCIATION_TEST_WAV) : wavFixture(true);
  assert.equal(validateWav(speech.toString('base64')), true);
  const settings = { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test-publishable',
    SUPABASE_SECRET_KEY: 'sb_secret_test', OPENAI_API_KEY: 'test-openai-key' };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const user = '10000000-0000-4000-8000-000000000001';
  async function run({ realtime = '', fileText = 'What the reader said.', audio = speech, assessmentStatus = 200, fileStatus = 200 } = {}) {
    const calls = [];
    const stub = t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (url.endsWith('/auth/v1/user')) return Response.json({ id: user });
      if (url.endsWith('/rpc/pronunciation_claim')) {
        assert.deepEqual(JSON.parse(options.body), { owner_id: user, op: 'analyze' });
        calls.push('quota');
        return Response.json(true);
      }
      if (url.endsWith('/audio/transcriptions')) {
        calls.push('transcribe');
        assert.deepEqual([...options.body.keys()], ['model', 'file']);
        assert.equal(options.body.get('model'), 'gpt-transcribe');
        assert.equal(options.headers['Content-Type'], undefined);
        assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()), speech);
        return Response.json({ text: fileText }, { status: fileStatus });
      }
      if (url.endsWith('/chat/completions')) {
        calls.push('analyze');
        const payload = JSON.parse(options.body);
        const [context, clip] = payload.messages[1].content;
        assert.equal(JSON.parse(context.text).transcript, realtime.trim() ? realtime : fileText);
        assert.equal(clip.input_audio.data, audio.toString('base64'));
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{}' } }] }, { status: assessmentStatus });
      }
      assert.fail(`Unexpected API call ${url}`);
    });
    const req = { method: 'POST', headers: { origin: 'http://localhost', host: 'localhost', cookie: 'scrollmind_journal_access=test' },
      body: { action: 'analyze', sentenceId: 's1', reference: 'The original sentence.', transcript: realtime, audio: audio.toString('base64') } };
    const res = { status(code) { this.code = code; }, setHeader() {}, send(json) { this.body = JSON.parse(json); } };
    try { await handler(req, res); } finally { stub.mock.restore(); }
    return { code: res.code, body: res.body, calls };
  }

  const fallback = await run();
  assert.equal(fallback.code, 200);
  assert.deepEqual(fallback.calls, ['quota', 'transcribe', 'quota', 'analyze']);
  assert.deepEqual(fallback.body.transcription, { source: 'recording', text: 'What the reader said.' });

  const recovered = await run({ assessmentStatus: 502 });
  assert.equal(recovered.code, 200);
  assert.equal(recovered.body.status, 'uncertain');
  assert.ok(recovered.body.analysisError);
  assert.deepEqual(recovered.body.transcription, fallback.body.transcription);

  const empty = await run({ fileText: '   ' });
  assert.deepEqual(empty.calls, ['quota', 'transcribe']);
  assert.equal(empty.body.status, 'uncertain');

  const providerFailure = await run({ fileStatus: 502 });
  assert.equal(providerFailure.code, 502);
  assert.deepEqual(providerFailure.calls, ['quota', 'transcribe']);

  const live = await run({ realtime: 'Already received from the live service.' });
  assert.deepEqual(live.calls, ['quota', 'analyze']);
  assert.equal(live.body.transcription, undefined);

  const silence = await run({ audio: wavFixture(false) });
  assert.deepEqual(silence.calls, []);
  assert.equal(silence.body.recordingTooQuiet, true);
  assert.equal(silence.body.status, 'uncertain');
});
