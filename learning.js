import { words } from './pronunciation-shared.js';

const $ = id => document.getElementById(id);
const dialog = $('articleLibrary');
const drafts = new Map();
let user, tab = 'custom', editing, history = [], timer, writer = Promise.resolve(), scope = 0;
let archive;
const local = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  put(key, data) { localStorage.setItem(key, JSON.stringify(data)); }
};
const draftKey = () => 'scrollmind.drafts.' + user.id;
const guestKey = 'scrollmind.guest-history.v1';

function message(text) { $('draftStatus').textContent = text; }
function button(label, action) {
  const node = document.createElement('button');
  node.type = 'button'; node.textContent = label; node.className = 'journal-secondary';
  node.addEventListener('click', action);
  return node;
}
async function request(path, body) {
  const response = await fetch(path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || '无法连接学习记录服务。');
  return data;
}
const api = (body, query = '') => request('/api/learning' + query, body);

async function identify() {
  if (!['https:', 'http:'].includes(location.protocol)) return null;
  const identity = (await request('/api/journal-auth')).user;
  if (identity?.id !== user?.id) {
    user = identity; drafts.clear(); history = []; editing = null; $('draftEditor').hidden = true;
  }
  return identity;
}

function openArchive() {
  archive ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('scrollmind-learning-audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('recordings');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('无法打开本机录音存储。'));
  });
  return archive;
}
async function recordings(owner, id, value) {
  if (value && !value.length && !archive) return [];
  const db = await openArchive();
  return new Promise((resolve, reject) => {
    const key = owner + ':' + id;
    const tx = db.transaction('recordings', value ? 'readwrite' : 'readonly');
    const store = tx.objectStore('recordings');
    const action = value ? store.put(value, key) : store.get(key);
    tx.oncomplete = () => resolve(action.result || []);
    tx.onabort = tx.onerror = () => reject(new Error('无法保存或读取本机录音。请检查浏览器储存空间。'));
  });
}

function cacheDrafts() {
  if (!user) return;
  try { local.put(draftKey(), [...drafts.values()]); }
  catch { message('浏览器储存已满，离线草稿可能无法恢复。请点击 Save Draft。'); }
}
function counts() {
  const text = $('draftContent').value;
  $('draftCounts').textContent = words(text, 'd').length + ' words · ' + text.length + ' / 16,000 characters';
}
function edit(item) {
  editing = item;
  $('draftEditor').hidden = false;
  $('draftTitle').value = item.title;
  $('draftContent').value = item.content;
  counts(); $('draftTitle').focus();
}
function makeDraft() {
  if (!user) return message('请先登录 Journal 账号。');
  const item = { id: crypto.randomUUID(), title: '', content: '', draft: true, dirty: false };
  edit(item);
}
function captureDraft() {
  if (!editing) return;
  editing = { ...editing, title: $('draftTitle').value, content: $('draftContent').value, dirty: true };
  drafts.set(editing.id, editing); cacheDrafts(); counts();
}
function writeDraft(item) {
  const owner = user?.id;
  const data = { action: 'draft', id: item.id, title: item.title, content: item.content, draft: item.draft };
  const task = writer.catch(() => {}).then(async () => {
    if (!owner || owner !== user?.id) throw new Error('登录账号已变更。');
    const { article } = await api(data);
    if (owner === user?.id && drafts.get(item.id) === item) {
      const saved = { ...article, dirty: false };
      drafts.set(item.id, saved);
      if (editing === item) editing = saved;
      cacheDrafts();
    }
    return article;
  });
  writer = task;
  return task;
}
function flush() {
  clearTimeout(timer);
  if (editing?.dirty) void writeDraft(editing).then(() => message('草稿已自动保存。'), () => message('草稿已保留在此浏览器，服务器同步待重试。'));
}
function recordDate(record) { return new Date(record.completed_at).toLocaleString(); }
function render() {
  const box = $('myArticleItems');
  box.replaceChildren();
  $('newDraft').hidden = !user || tab === 'completed';
  for (const node of dialog.querySelectorAll('[data-articles]')) {
    node.setAttribute('aria-pressed', String(node.dataset.articles === tab));
    node.classList.toggle('active', node.dataset.articles === tab);
  }
  if (tab === 'completed') {
    const today = new Date().toDateString();
    const daily = history.filter(row => new Date(row.completed_at).toDateString() === today);
    const stats = document.createElement('p');
    stats.textContent = '今天完成 ' + new Set(daily.map(row => (row.batch_no || 'custom') + ':' + row.article_id)).size + ' 篇 · ' +
      Math.round(daily.reduce((seconds, row) => seconds + row.reading_seconds, 0) / 60) + ' 分钟';
    box.append(stats);
    for (const record of history) {
      const row = document.createElement('div'); row.className = 'article-row';
      const title = document.createElement('span');
      title.textContent = record.title + ' · ' + recordDate(record) + ' · ' + record.reading_seconds + 's · Reading Completed' +
        (record.pronunciation_completed ? ' · Pronunciation Completed' : ' · Pronunciation Incomplete');
      row.append(title, button('Review', async () => {
        try {
          const detail = user ? (await api(null, '?id=' + encodeURIComponent(record.id))).record : record;
          const audio = (detail.payload.recordingIds?.length ? await recordings(user?.id || 'guest', detail.id) : []) || [];
          await window.ScrollMind.reviewReading({ ...detail, archiveOwner: user?.id || 'guest' }, audio);
          dialog.close();
        } catch (error) { message(error.message); }
      }));
      box.append(row);
    }
    return;
  }
  for (const item of drafts.values()) {
    if (tab === 'drafts' && !item.draft) continue;
    const row = document.createElement('div'); row.className = 'article-row';
    const title = document.createElement('span');
    title.textContent = (item.title.trim() || 'Untitled Article') + (item.draft ? ' · Draft' : '');
    row.append(title, button('Edit', () => { flush(); edit(item); }));
    if (!item.draft) row.append(button('Read', () => { flush(); if (window.ScrollMind.openCustom(item)) dialog.close(); }));
    box.append(row);
  }
  if (!box.childElementCount) box.textContent = tab === 'drafts' ? '暂无草稿。' : '暂无自定义文章。';
}

async function open() {
  if (window.ScrollMindVoice?.canNavigate() === false) return;
  const version = ++scope;
  if (!dialog.open) dialog.showModal();
  message('正在读取文章…');
  try {
    await identify();
    if (version !== scope) return;
    $('draftSignIn').hidden = !!user;
    if (!user) {
      history = local.get(guestKey, []);
      message('登录 Journal 账号后可保存和同步自定义文章。');
      render(); return;
    }
    const cached = local.get(draftKey(), []);
    for (const item of cached) drafts.set(item.id, item);
    render();
    const data = await api();
    if (version !== scope) return;
    const remoteIds = new Set(data.articles.map(item => item.id));
    for (const [id, localDraft] of drafts) if (!remoteIds.has(id) && !localDraft.dirty) drafts.delete(id);
    for (const item of data.articles) if (!drafts.get(item.id)?.dirty) drafts.set(item.id, { ...item, dirty: false });
    history = data.history;
    cacheDrafts(); message(''); render();
  } catch (error) { message(error.message); render(); }
}

async function saveFromEditor(publish) {
  if (!editing || !user) throw new Error('请先登录并打开草稿。');
  clearTimeout(timer);
  captureDraft();
  if (!editing.content.trim()) throw new Error('Article Content 不能为空。');
  if (publish) {
    editing = { ...editing, draft: false };
    drafts.set(editing.id, editing); cacheDrafts();
  }
  const article = await writeDraft(editing);
  render();
  return article;
}

$('navCustom').addEventListener('click', () => void open());
$('myArticlesClose').addEventListener('click', () => dialog.close());
$('myDaily').addEventListener('click', () => { dialog.close(); window.ScrollMind.openDailyLibrary(); });
$('draftSignIn').addEventListener('click', () => { dialog.close(); $('navJournal').click(); });
$('newDraft').addEventListener('click', () => { flush(); makeDraft(); });
dialog.addEventListener('close', flush);
dialog.querySelectorAll('[data-articles]').forEach(node => node.addEventListener('click', () => {
  flush(); tab = node.dataset.articles; $('draftEditor').hidden = true; render();
}));
$('draftEditor').addEventListener('input', () => {
  captureDraft(); clearTimeout(timer); timer = setTimeout(flush, 800); render();
});
$('draftEditor').addEventListener('submit', async event => {
  event.preventDefault();
  try { await saveFromEditor(false); message('草稿已保存。'); }
  catch (error) { message(error.message); }
});
$('draftStart').addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  try { const article = await saveFromEditor(true); if (window.ScrollMind.openCustom(article)) dialog.close(); }
  catch (error) { message(error.message); }
  finally { $('draftStart').disabled = false; }
});
$('draftDelete').addEventListener('click', async () => {
  if (!editing || !window.confirm('删除这篇草稿或自定义文章？已完成的学习记录会保留。')) return;
  const item = editing;
  clearTimeout(timer);
  try {
    await writer.catch(() => {});
    await api({ action: 'delete', id: item.id });
    drafts.delete(item.id); editing = null; $('draftEditor').hidden = true;
    cacheDrafts(); render(); message('已删除。');
  } catch (error) { message(error.message); }
});
window.addEventListener('scrollmind:signout', () => {
  scope++; clearTimeout(timer); user = null; editing = null; history = []; drafts.clear();
  $('draftEditor').reset(); $('draftEditor').hidden = true;
});

window.ScrollMindLearning = {
  nextCustom(id) {
    const items = Array.from(drafts.values()).filter(article => !article.draft);
    const index = items.findIndex(article => article.id === id);
    return items.length > 1 && index >= 0 ? items[(index + 1) % items.length] : null;
  },
  async removeRecording(owner, readingId, recordingId) {
    const current = await recordings(owner, readingId);
    await recordings(owner, readingId, current.filter(item => item.id !== recordingId));
  },
  async complete(id, record, audio) {
    const identity = await identify();
    if (record.batch_no === null && !identity) throw new Error('请登录自定义文章所属的 Journal 账号。');
    const owner = identity?.id || 'guest';
    if (audio.length) await recordings(owner, id, audio);
    record.payload.recordingIds = audio.map(item => item.id);
    if (identity) {
      const { record: saved } = await api({ action: 'complete', id, record });
      return { ...saved, owner };
    }
    const existing = local.get(guestKey, []);
    const previous = existing.find(item => item.id === id);
    if (previous) return { ...previous, owner };
    const result = { ...record, id, completed_at: new Date().toISOString() };
    local.put(guestKey, [result, ...existing]);
    return { ...result, owner };
  }
};
