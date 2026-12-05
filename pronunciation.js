import { alignTranscript, articleSentences, words } from './pronunciation-shared.js';
import { PronunciationCapture, wavBase64 } from './pronunciation-audio.js';

const $ = id => document.getElementById(id);
const panel = $('pronunciationPanel');
const featureNames = { vowels: '元音', consonants: '辅音', word_stress: '单词重音', syllables: '音节', ending_sounds: '尾音',
  linking: '连读', intonation: '语调', rhythm: '节奏', fluency: '流利度' };
const verdict = { pass: '通过', issue: '有明确问题', uncertain: '无法确认', skipped: '已手动跳过', not_applicable: '不适用' };
let article, sentences = [], selected = 0, phase = 'idle', capture, taskTake, user, revision = 0;
let pendingInterruption, liveTarget, liveText = '', requestScope = new AbortController();
let resumeNormal = false;
const results = new Map(), tasks = new Map(), demos = new Map();
const originals = [];
const articleButtons = [];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(label, action, className = 'journal-secondary') {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function status(text) { $('pronStatus').textContent = text; }
function controls() {
  const active = phase === 'recording' || phase === 'paused';
  $('pronStart').disabled = phase !== 'idle' || !sentences.length;
  $('pronPause').disabled = !active;
  $('pronPause').textContent = phase === 'paused' ? '继续' : '暂停';
  $('pronNext').disabled = phase !== 'recording' || !!taskTake || selected >= sentences.length - 1;
  $('pronStop').disabled = !active;
  articleButtons.forEach((node, i) => { node.disabled = phase !== 'idle'; node.setAttribute('aria-pressed', String(i === selected)); });
}
function setPhase(value) { phase = value; controls(); renderWorkshop(); renderOriginals(); }

async function request(path, body, signal = requestScope.signal) {
  const response = await fetch(path, { signal, ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401) { user = null; $('pronSignIn').hidden = false; }
    throw new Error(data?.error || '请求失败，请重试。');
  }
  return data;
}
const api = body => request('/api/pronunciation', body);

function player(url, label) {
  const node = element('audio');
  node.src = url;
  node.controls = true;
  node.preload = 'metadata';
  node.setAttribute('aria-label', label);
  return node;
}
function dropTrack(clip) {
  if (clip?.url) URL.revokeObjectURL(clip.url);
  if (clip) { clip.url = null; clip.blob = null; }
}

function refreshArticle(force = false) {
  const next = window.ScrollMind?.pronunciationArticle();
  if (!next || (!force && article?.body === next.body && article.id === next.id && article.batch === next.batch)) return;
  revision++;
  requestScope.abort();
  requestScope = new AbortController();
  const previousCapture = capture;
  capture = null;
  previousCapture?.dispose();
  for (const item of originals) { dropTrack(item); item.clips.forEach(dropTrack); }
  for (const item of tasks.values()) dropTrack(item.latest);
  for (const url of demos.values()) URL.revokeObjectURL(url);
  demos.clear();
  originals.length = 0;
  results.clear(); tasks.clear();
  if ($('pronWordDialog').open) $('pronWordDialog').close();
  article = next; sentences = articleSentences(article.body); selected = 0; taskTake = null; liveTarget = null; liveText = ''; pendingInterruption = null;
  $('pronArticleTitle').textContent = article.title;
  $('pronArticle').replaceChildren();
  articleButtons.length = 0;
  let group = -1, paragraph;
  sentences.forEach((sentence, index) => {
    if (group !== sentence.group) { group = sentence.group; paragraph = element('p'); $('pronArticle').append(paragraph); }
    const node = button(sentence.text, () => {
      selected = index;
      controls();
      status(`将从第 ${index + 1} 句开始。`);
    }, 'pron-sentence');
    paragraph.append(node, ' ');
    articleButtons.push(node);
  });
  setPhase('idle'); renderTranscript(); status('');
}

function mode(training) {
  const wasTraining = !panel.hidden;
  if (training) {
    refreshArticle();
    if (!wasTraining) resumeNormal = window.ScrollMind.pauseForPronunciation();
  }
  else if (capture && phase !== 'finishing') interrupt('已离开发音训练，记录已停止。');
  panel.hidden = !training;
  document.querySelector('#readingDashboard .reader-column').hidden = training;
  document.querySelector('#readingDashboard .insights-column').hidden = training;
  for (const [id, active] of [['normalReadingMode', !training], ['pronunciationMode', training]]) {
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', String(active));
  }
}

function align(clip) {
  return alignTranscript(clip.target.wordId ? clip.target.words.filter(w => w.id === clip.target.wordId) : clip.target.words,
    words(clip.transcript.slice(0, 1500), `${clip.target.id}-spoken`));
}
function assessmentDetail(word, finding) {
  $('pronWordTitle').textContent = word;
  const details = $('pronWordDetail');
  details.replaceChildren();
  for (const [label, value] of [['美式 IPA', finding.ipa], ['音节', finding.syllables], ['重音', finding.stress],
    ['听到的问题', finding.evidence], ['如何纠正', finding.correctionZh], ['Try this', finding.correctionEn]]) {
    if (!value) continue;
    const p = element('p');
    p.append(element('strong', `${label} `), value);
    details.append(p);
  }
  $('pronWordDialog').showModal();
}

function transcriptLine(clip) {
  const line = element('p', '', 'pron-spoken');
  if (!clip.transcript.trim()) {
    line.textContent = clip.transcribing ? '正在用原始录音补转文字…' :
      clip.transcriptionSource === 'recording' ? '录音补转仍未识别到文字。' :
      clip.final ? '实时转录没有识别到文字。' : '尚无完整转录。';
    return line;
  }
  if (!clip.comparison) { line.append(element('span', clip.transcript, 'pron-uncertain')); return line; }
  let end = 0;
  for (const word of clip.comparison.spoken) {
    line.append(clip.transcript.slice(end, word.start));
    const finding = clip.assessment?.words.find(item => item.id === word.expectedId);
    const kind = word.kind === 'match' ? finding?.status || 'uncertain' : word.kind === 'ambiguous' ? 'uncertain' : 'difference';
    const label = { substitute: '转录与原文不同', repeat: '可能重复', extra: '转录多出的词', ambiguous: '词序对齐无法确认' }[word.kind] || verdict[kind];
    const node = finding?.status === 'issue' && word.kind !== 'ambiguous'
      ? button(word.text, () => assessmentDetail(clip.target.words.find(w => w.id === word.expectedId).text, finding), `pron-word pron-${kind}`)
      : element('span', word.text, `pron-word pron-${kind}`);
    node.setAttribute('aria-label', `${word.text} · ${label}${finding?.status === 'issue' && kind === 'difference' ? ' · 有发音反馈' : ''}`);
    node.title = label;
    node.dataset.wordId = word.expectedId || word.id;
    line.append(node);
    end = word.end;
  }
  line.append(clip.transcript.slice(end));
  return line;
}

function renderTranscript() {
  const view = $('pronTranscript');
  view.replaceChildren();
  const captured = new Map(results);
  if (!taskTake) for (const clip of capture?.clips || []) captured.set(clip.target.id, clip);
  for (const [id, clip] of [...captured].sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))) {
    const row = element('div', '', 'pron-turn');
    row.dataset.sentenceId = id;
    row.append(element('small', `第 ${id.slice(1)} 句${clip.transcriptionSource === 'recording' ? ' · 录音补转' : ''}${clip.assessment ? ` · ${verdict[clip.assessment.status]}` : ''}`), transcriptLine(clip));
    if (clip.comparison?.omitted.length) {
      const note = element('p', '转录中可能漏读：', 'pron-note');
      for (const word of clip.comparison.omitted) {
        const token = element('span', word.text, 'pron-word pron-difference');
        token.dataset.wordId = word.id;
        note.append(token, ' ');
      }
      row.append(note);
    }
    if (clip.comparison?.differs) row.append(element('p', '转录与原文有差异，请回听核对。', 'pron-note'));
    if (clip.comparison?.possibleRepeats.length) row.append(element('p', `可能重复：${clip.comparison.possibleRepeats.join(' · ')}`, 'pron-note pron-difference'));
    if (clip.error) row.append(element('p', clip.error, 'pron-note'));
    if (clip.assessment) row.append(featureReport(clip.assessment));
    view.append(row);
  }
  if (!taskTake && liveTarget && liveText && !capture?.clips.some(clip => clip.target === liveTarget && clip.transcript === liveText)) {
    const row = element('div', '', 'pron-turn');
    row.append(element('small', '实时转录中'), element('p', liveText, 'pron-spoken pron-uncertain'));
    view.append(row);
  }
  if (!view.childElementCount) view.append(element('p', '开始朗读后，实时转录会显示在这里。', 'pron-note'));
  if (phase === 'recording') view.scrollTop = view.scrollHeight;
}

function featureReport(assessment) {
  const details = element('details', '', 'pron-features');
  details.append(element('summary', '查看发音维度'));
  for (const [key, value] of Object.entries(assessment.features)) {
    const p = element('p', `${featureNames[key]} · ${verdict[value.status]}${value.evidence ? ` · ${value.evidence}` : ''}`);
    if (value.correctionZh) p.append(element('br'), value.correctionZh, ' / ', value.correctionEn);
    details.append(p);
  }
  return details;
}

function renderOriginals() {
  const view = $('pronRecordings');
  view.hidden = originals.length === 0;
  // Keep audio elements mounted while the user listens.
  if (view.dataset.count === originals.map(item => item.url).join(',')) return;
  view.dataset.count = originals.map(item => item.url).join(',');
  view.replaceChildren(element('h3', '原始录音'));
  originals.forEach(item => {
    const row = element('div', '', 'pron-take');
    row.append(element('span', item.label), player(item.url, item.label), button('删除录音', () => {
      dropTrack(item); item.clips.forEach(dropTrack);
      originals.splice(originals.indexOf(item), 1);
      renderOriginals(); renderWorkshop();
    }));
    view.append(row);
  });
}

async function start(target, practice = null) {
  if (phase !== 'idle') return;
  const version = revision;
  taskTake = practice; liveTarget = null; liveText = ''; pendingInterruption = null;
  setPhase('starting'); status('正在验证登录并连接麦克风…');
  try {
    ({ user } = await request('/api/journal-auth'));
    if (version !== revision || document.hidden || panel.hidden || $('readingDashboard').hidden) return;
    $('pronSignIn').hidden = !!user;
    if (!user) throw new Error('请先使用 Journal 账号登录。');
    const active = new PronunciationCapture({
      onText: (target, value) => {
        if (capture !== active) return;
        liveTarget = target; liveText = value;
        if (taskTake) { const node = $('pronPracticeLive'); if (node) node.textContent = value; }
        else renderTranscript();
      },
      onInterrupt: message => { if (capture === active) interrupt(message); },
      onLimit: message => { if (capture === active) interrupt(message); }
    });
    capture = active;
    await active.start(async (sdp, signal) => (await request('/api/pronunciation', { action: 'realtime', sdp }, signal)).sdp, target);
    if (version !== revision || capture !== active) return;
    setPhase('recording');
    if (practice) $('pronStop').scrollIntoView({ block: 'nearest' });
    status(practice ? '正在录制训练片段。读完后点击「结束并分析」。' : `正在录第 ${selected + 1} 句。读完后点击「下一句」。`);
  } catch (error) {
    if (version !== revision || phase !== 'starting') return;
    const failed = capture;
    capture = null;
    failed?.dispose();
    taskTake = null;
    setPhase('idle');
    status(error.name === 'NotAllowedError' ? '麦克风权限被拒绝。请在浏览器网站设置中启用麦克风。' :
      error.name === 'NotFoundError' ? '找不到麦克风。连接麦克风后重试。' : error.message);
  } finally {
    if (version === revision && phase === 'starting' && !capture) { taskTake = null; setPhase('idle'); }
  }
}

function interrupt(message) {
  if (phase === 'starting' && capture) {
    const previous = capture;
    capture = null; taskTake = null;
    previous.dispose(); setPhase('idle'); status(message);
  }
  if (phase === 'stepping') pendingInterruption = message;
  if (phase === 'recording' || phase === 'paused') void finish(message);
}

async function nextSentence() {
  if (phase !== 'recording' || !capture) return;
  const previous = capture;
  setPhase('stepping'); status('正在标记句子边界…');
  try {
    await previous.next(sentences[selected + 1]);
    if (capture !== previous) return;
    selected++; liveTarget = null; liveText = '';
    articleButtons[selected].scrollIntoView({ block: 'nearest' });
    setPhase('recording'); renderTranscript();
    if (pendingInterruption) { interrupt(pendingInterruption); return; }
    status(`正在录第 ${selected + 1} 句。`);
  } catch {
    if (capture === previous) await finish('句子切换中断。');
  }
}

async function analyze(clip) {
  if (!clip.blob?.size) { clip.error = '这句没有可分析的录音。'; return; }
  const realtime = clip.final && clip.transcript.length <= 1500 && clip.transcript.trim();
  if (realtime) clip.comparison = align(clip);
  else {
    clip.transcript = '';
    clip.transcribing = true;
    if (!taskTake) renderTranscript();
  }
  try {
    const audio = await wavBase64(clip.blob);
    if (!clip.blob) return;
    const { transcription, recordingTooQuiet, analysisError, ...assessment } = await api({ action: 'analyze',
      sentenceId: clip.target.id, wordId: clip.target.wordId, reference: clip.target.text, transcript: clip.transcript, audio });
    clip.assessment = assessment;
    if (transcription?.source === 'recording') {
      clip.transcript = transcription.text;
      clip.transcriptionSource = 'recording';
      clip.final = true;
      if (clip.transcript.trim()) clip.comparison = align(clip);
      else clip.error = '原始录音没有识别到清晰的语音，发音暂时无法确认。';
    }
    if (recordingTooQuiet) clip.error = '这段录音的声音太小，无法可靠检查。';
    if (analysisError) clip.error = analysisError;
  } catch (error) { clip.error = error.message; }
  finally { clip.transcribing = false; }
}

async function finish(message = '') {
  const active = capture, practice = taskTake, version = revision;
  if (!active) return;
  setPhase('finishing'); status(`${message} 正在整理录音和转录…`.trim());
  try {
    const { blob, clips } = await active.finish();
    if (version !== revision) return;
    capture = null; liveTarget = null; liveText = '';
    const label = practice ? `训练录音 · 第 ${practice.task.target.id.slice(1)} 句` : `朗读录音 · 第 ${clips[0]?.target.id.slice(1) || '?'} 句起`;
    if (blob?.size) originals.push({ label, url: URL.createObjectURL(blob), clips });
    for (const clip of clips) {
      if (clip.blob?.size) clip.url = URL.createObjectURL(clip.blob);
      if (!practice) results.set(clip.target.id, clip);
    }
    renderOriginals(); renderTranscript();
    for (const [index, clip] of clips.entries()) {
      status(`正在检查音频 ${index + 1} / ${clips.length}…`);
      await analyze(clip);
      if (version !== revision) return;
      if (practice) saveAttempt(practice, clip);
      else updateTask(clip);
      renderTranscript();
    }
    status(`${message} ${clips.some(clip => clip.error) ? '有片段无法分析，详情见转录栏或训练列表。' : '本次音频检查完成。'}`.trim());
  } catch (error) {
    if (version === revision) status(error.message || '录音处理中断。');
  } finally {
    active.dispose();
    if (version === revision) { capture = null; taskTake = null; pendingInterruption = null; setPhase('idle'); }
  }
}

function historyKey(task) { return `scrollmind.pron.v1.${user.id}.${article.batch}.${article.id}.${task.target.id}`; }
function readHistory(task) {
  if (!user) return [];
  try {
    const items = JSON.parse(localStorage.getItem(historyKey(task)) || '[]');
    return Array.isArray(items) ? items.filter(item => typeof item?.at === 'number' && Object.hasOwn(verdict, item.status)) : [];
  } catch { return []; }
}
function logAttempt(task, state, wordId) {
  task.history.push({ at: Date.now(), status: state, wordId });
  if (user) try { localStorage.setItem(historyKey(task), JSON.stringify(task.history)); } catch { /* The session still has the history. */ }
}

function updateTask(clip) {
  const audioIssues = clip.assessment?.words.filter(item => item.status === 'issue').map(item => item.id) || [];
  const lexical = [...(clip.comparison?.omitted.map(item => item.id) || []),
    ...(clip.comparison?.spoken.filter(item => item.kind === 'substitute').map(item => item.expectedId) || [])];
  const pending = clip.target.words.filter(word => audioIssues.includes(word.id) || lexical.includes(word.id));
  const hasProblem = clip.assessment?.status === 'issue' || clip.comparison?.differs;
  const already = tasks.get(clip.target.id);
  if (!hasProblem && clip.assessment?.status === 'pass' && clip.comparison) return;
  if (already && !already.done) {
    already.original = clip;
    already.pending = clip.target.words.filter(word => already.pending.includes(word) || pending.includes(word));
  } else {
    const task = { target: clip.target, original: clip, pending, done: null };
    task.history = readHistory(task);
    tasks.set(clip.target.id, task);
  }
}

function saveAttempt(practice, clip) {
  const { task, wordId } = practice;
  if (task.latest !== task.original) dropTrack(task.latest);
  task.latest = clip;
  const checked = clip.assessment?.status;
  const state = checked === 'issue' ? 'issue' : checked === 'pass' && clip.comparison && !clip.comparison.differs ? 'pass' : 'uncertain';
  task.lastStatus = state;
  logAttempt(task, state, wordId);
  if (state === 'pass') {
    if (wordId) task.pending = task.pending.filter(word => word.id !== wordId);
    else task.done = 'pass';
  }
}

async function demo(target, wordId, slot, slow, trigger) {
  const key = wordId ? target.words.find(word => word.id === wordId).text : target.text;
  const version = revision;
  trigger.disabled = true;
  try {
    let url = demos.get(key);
    if (!url) {
      const data = await api({ action: 'demo', sentenceId: target.id, reference: target.text, wordId });
      if (version !== revision) return;
      url = demos.get(key);
      if (!url) {
        const bytes = Uint8Array.from(atob(data.audio), char => char.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
        demos.set(key, url);
      }
    }
    if (!slot.isConnected) return;
    const audio = player(url, 'AI 生成的美式示范');
    audio.playbackRate = slow ? 0.75 : 1;
    slot.replaceChildren(audio);
    await audio.play().catch(() => { status('示范已准备好，请点击播放器开始。'); });
  } catch (error) { if (version === revision) status(error.message); }
  finally { trigger.disabled = false; }
}

function renderWorkshop() {
  const workshop = $('pronWorkshop'), view = $('pronTask');
  const order = [...tasks.values()].sort((a, b) => Number(a.target.id.slice(1)) - Number(b.target.id.slice(1)));
  workshop.hidden = !order.length;
  view.replaceChildren();
  if (!order.length) return;
  const task = order.find(item => !item.done);
  const queue = element('p', order.map(item => `${item.target.id.slice(1)} · ${item.done ? verdict[item.done] : '待练习'}`).join('　'), 'pron-note');
  view.append(queue);
  if (!task) {
    view.append(element('p', '本轮训练结束。'));
    for (const item of order) view.append(attemptHistory(item));
    return;
  }
  const { target } = task;
  view.append(element('h4', `第 ${target.id.slice(1)} 句`), element('p', target.text, 'pron-spoken'));
  const word = task.pending[0];
  if (word) view.append(element('p', `先练单词：${task.pending.map(item => item.text).join(' · ')}。当前：${word.text}`));
  else view.append(element('p', '现在重新朗读完整句子。'));
  const issues = task.original.assessment?.words.filter(item => item.status === 'issue') || [];
  for (const finding of issues) view.append(button(target.words.find(item => item.id === finding.id).text,
    () => assessmentDetail(target.words.find(item => item.id === finding.id).text, finding), 'pron-word pron-issue'), ' ');
  if (task.original.error) view.append(element('p', task.original.error, 'pron-note'));
  if (task.original.assessment) view.append(featureReport(task.original.assessment));
  if (task.original.url) view.append(player(task.original.url, '这一句的原始录音'));

  const actions = element('div', '', 'pron-actions');
  const slot = element('div');
  const normal = button('示范 · 正常', () => void demo(target, word?.id, slot, false, normal));
  const slow = button('示范 · 慢速', () => void demo(target, word?.id, slot, true, slow));
  const retry = button(word ? `录制 ${word.text}` : '重新录制整句', () => void start({ ...target, wordId: word?.id }, { task, wordId: word?.id }), 'journal-primary');
  const skip = button('手动跳过此句', () => {
    task.done = 'skipped'; logAttempt(task, 'skipped', null); renderWorkshop();
  });
  for (const control of [normal, slow, retry, skip]) control.disabled = phase !== 'idle';
  actions.append(normal, slow, retry, skip);
  view.append(actions, element('p', '示范由 AI 生成 · 录音时请用上方录音控制。', 'pron-note'), slot);
  const live = element('p', taskTake ? liveText : '', 'pron-spoken');
  live.id = 'pronPracticeLive';
  view.append(live);
  if (task.latest) {
    view.append(element('p', `上次训练 · ${verdict[task.lastStatus]}${task.latest.transcriptionSource === 'recording' ? ' · 录音补转' : ''}${task.latest.error ? ` · ${task.latest.error}` : ''}`));
    if (task.latest.url) view.append(player(task.latest.url, '上次练习录音'));
    view.append(transcriptLine(task.latest));
    if (task.latest.assessment) view.append(featureReport(task.latest.assessment));
  }
  for (const item of order.filter(item => item === task || item.done)) view.append(attemptHistory(item));
}

function attemptHistory(task) {
  const details = element('details', '', 'pron-features');
  const count = task.history.filter(item => item.status !== 'skipped').length;
  details.append(element('summary', `第 ${task.target.id.slice(1)} 句 · ${count} 次练习`));
  const dates = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
  for (const item of task.history.slice(-20).reverse()) {
    const word = task.target.words.find(word => word.id === item.wordId);
    details.append(element('p', `${dates.format(item.at)} · ${word?.text || '整句'} · ${verdict[item.status]}`));
  }
  return details;
}

$('pronunciationMode').addEventListener('click', () => mode(true));
$('normalReadingMode').addEventListener('click', () => {
  mode(false);
  if (resumeNormal) { resumeNormal = false; window.ScrollMind.resumeAfterPronunciation(); }
});
$('pronSignIn').addEventListener('click', () => $('navJournal').click());
$('pronStart').addEventListener('click', () => void start(sentences[selected]));
$('pronNext').addEventListener('click', () => void nextSentence());
$('pronStop').addEventListener('click', () => void finish());
$('pronPause').addEventListener('click', () => {
  const pause = phase !== 'paused';
  try {
    capture.pause(pause); setPhase(pause ? 'paused' : 'recording'); status(pause ? '录音已暂停。' : '继续录音。');
  } catch { interrupt('录音无法继续。'); }
});
window.addEventListener('scrollmind:article', () => refreshArticle());
window.addEventListener('scrollmind:journal', () => { resumeNormal = false; mode(false); });
window.addEventListener('scrollmind:signout', () => { user = null; refreshArticle(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt('页面切至后台，录音已停止。'); });
window.addEventListener('pagehide', () => refreshArticle(true));
refreshArticle();
