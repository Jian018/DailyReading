import { DEFAULT_TIMEZONE, journalDate, validTimezone, wordCount } from './journal-shared.js';

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let user = null;
let date = null;
let entry = null;
let baseVersion = null;
let mood = null;
let dirty = false;
let busy = false;
let conflict = false;
let serverVersion = null;
let storageFailed = false;
let month = journalDate().slice(0, 7);
let page = 0;
let historyRequest = 0;
let searchTimer;
let refreshPromise;

function status(message, error = false) {
  $('journalStatus').textContent = message;
  $('journalStatus').classList.toggle('journal-error', error);
}

async function request(path, options = {}, retry = true) {
  const response = await fetch(path, { credentials: 'same-origin', ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && (path.startsWith('/api/journal?') || path === '/api/journal')) {
    if (retry) {
      refreshPromise ||= request('/api/journal-auth', {}, false).finally(() => { refreshPromise = null; });
      const refreshed = await refreshPromise;
      if (refreshed.user?.id === user?.id) return request(path, options, false);
    }
  }
  if (!response.ok) {
    const error = new Error(data.error || 'The journal service is unavailable. Your local writing is safe.');
    error.status = response.status; error.entry = data.entry;
    throw error;
  }
  return data;
}

const post = (path, body, method = 'POST') => request(path, { method, body: JSON.stringify(body) });
const recoveryKey = () => user && date ? `scrollmind-journal:${user.id}:${date}` : null;
function persistDraft() {
  if (!dirty || !recoveryKey()) return;
  try {
    localStorage.setItem(recoveryKey(), JSON.stringify({ original_text: $('journalText').value, mood, updated_at: baseVersion }));
    storageFailed = false;
    $('journalDraftStatus').textContent = 'Recovery draft saved on this device';
  } catch {
    storageFailed = true;
    $('journalDraftStatus').textContent = 'Browser storage unavailable — use Save Draft before leaving';
  }
}

function clearRecovery() {
  try { localStorage.removeItem(recoveryKey()); } catch { /* Keep the cloud record usable. */ }
}

function setBusy(value) {
  busy = value;
  $('journalWorkspace').setAttribute('aria-busy', String(value));
  for (const id of ['journalSave', 'journalReview', 'journalDelete', 'journalConfirmDelete', 'journalTodayTab', 'journalHistoryTab', 'journalTimezone', 'journalSignOut']) $(id).disabled = value;
  $('journalText').readOnly = value;
  $('journalMood').disabled = value;
  $('journalSave').disabled = value || conflict;
  $('journalReview').disabled = value || conflict || !$('journalText').value.trim();
}

function showSection(history) {
  persistDraft();
  $('journalEditor').hidden = history;
  $('journalHistory').hidden = !history;
  $('journalTodayTab').classList.toggle('active', !history);
  $('journalTodayTab').setAttribute('aria-pressed', String(!history));
  $('journalHistoryTab').classList.toggle('active', history);
  $('journalHistoryTab').setAttribute('aria-pressed', String(history));
  if (history) $('journalFeedback').hidden = true;
}

function updateWriting() {
  const text = $('journalText').value;
  $('journalWordCount').textContent = `${wordCount(text)} words · ${text.length.toLocaleString()} / 3,000 characters`;
  document.querySelectorAll('[data-mood]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.mood) === mood)));
  $('journalEntryTitle').textContent = entry?.title || 'A moment from your day';
  $('journalDateLabel').textContent = `${date} · ${user?.timezone || DEFAULT_TIMEZONE} · Today: ${journalDate(user?.timezone)}`;
  $('journalDelete').hidden = !entry;
  setBusy(busy);
  renderFeedback();
}

function showConflict(saved) {
  serverVersion = saved;
  conflict = true;
  $('journalConflict').hidden = false;
  $('journalServerText').textContent = saved?.original_text || '(No entry is currently saved for this date.)';
  setBusy(busy);
}

async function openEntry(targetDate) {
  if (busy || !user) return;
  ++historyRequest;
  persistDraft();
  setBusy(true);
  status('Loading your journal…');
  try {
    const result = await request(`/api/journal?date=${targetDate}`);
    date = targetDate; entry = result.entry; mood = entry?.mood ?? null;
    baseVersion = entry?.updated_at || null;
    dirty = false; conflict = false; serverVersion = null;
    $('journalConflict').hidden = true;
    $('journalDeleteConfirm').hidden = true;
    $('journalText').value = entry?.original_text || '';
    try {
      const recovery = JSON.parse(localStorage.getItem(recoveryKey()) || 'null');
      if (recovery && typeof recovery.original_text === 'string') {
        if (recovery.original_text !== (entry?.original_text || '') || recovery.mood !== (entry?.mood ?? null)) {
          $('journalText').value = recovery.original_text;
          mood = [1, 2, 3, 4, 5].includes(recovery.mood) ? recovery.mood : null;
          baseVersion = recovery.updated_at || null;
          dirty = true;
          if (recovery.updated_at !== (entry?.updated_at || null)) showConflict(entry);
        } else clearRecovery();
      }
    } catch { /* A broken local draft must not prevent access to a saved entry. */ }
    showSection(false);
    $('journalDraftStatus').textContent = dirty ? 'Recovered writing from this device' : entry ? 'Saved to your private journal' : 'Write freely. One sentence is enough.';
    status(conflict ? 'Compare the saved version with your recovered writing before saving.' : dirty ? 'Your unfinished writing was recovered.' : '');
    updateWriting();
  } catch (error) { status(error.message, true); }
  finally { setBusy(false); }
}

function renderFeedback() {
  const feedback = entry?.ai_feedback;
  const target = $('journalFeedback');
  target.hidden = !feedback || entry?.review_status !== 'reviewed' || $('journalText').value !== entry.original_text || !$('journalHistory').hidden;
  if (target.hidden) return;
  const block = (title, text, action = '') => `<section class="insight-card journal-feedback-card"><div class="journal-feedback-heading"><h3>${title}</h3>${action}</div><p class="journal-prose">${escape(text)}</p></section>`;
  target.innerHTML = `<h3 class="journal-review-title">${escape(feedback.journal_title)}</h3>` +
    block('Original Journal', entry.original_text) +
    block('Corrected English', feedback.corrected_text, '<button type="button" id="journalCopy">Copy corrected text</button>') +
    block('Natural English', feedback.natural_text) +
    block('Chinese Translation', feedback.chinese_translation) +
    `<section class="insight-card journal-feedback-card"><h3>Grammar Explanation</h3>${feedback.grammar_corrections.length ? feedback.grammar_corrections.map(item => `<article class="journal-learning-item"><h4>${escape(item.error_type)}</h4><p><del>${escape(item.original_text)}</del><br><strong>${escape(item.corrected_text)}</strong></p><p>${escape(item.explanation_en)}</p><p lang="zh-CN">${escape(item.explanation_cn)}</p><p class="journal-example">${escape(item.example_sentence)}</p></article>`).join('') : '<p>No important grammar corrections needed. Keep writing!</p>'}</section>` +
    `<section class="insight-card journal-feedback-card"><h3>Today's Vocabulary</h3>${feedback.vocabulary.length ? feedback.vocabulary.map((item, index) => `<article class="journal-learning-item"><h4>${escape(item.word)} <small>${escape(item.phonetic)}</small></h4><p>${escape(item.meaning_cn)}</p><p class="journal-example">${escape(item.example_sentence)}<br>${escape(item.example_translation_cn)}</p><button type="button" data-journal-word="${index}">Save to My Vocabulary</button></article>`).join('') : '<p>No new vocabulary for this entry.</p>'}<p class="journal-note">My Vocabulary uses the existing vocabulary collection on this device.</p></section>` +
    block('Daily Learning Point', feedback.daily_learning_point) + block('Keep going', feedback.encouragement);
}

async function saveEntry(action) {
  if (busy || conflict || !user || !date) return;
  persistDraft();
  setBusy(true);
  status(action === 'review' ? 'Saving your draft and reviewing with AI…' : 'Saving your private draft…');
  const payload = { action, journal_date: date, original_text: $('journalText').value, mood, updated_at: baseVersion };
  try {
    const result = await post('/api/journal', payload);
    entry = result.entry; baseVersion = entry.updated_at; dirty = false; storageFailed = false; clearRecovery();
    $('journalDraftStatus').textContent = 'Saved to your private journal';
    updateWriting();
    status(action === 'review' ? result.cached ? 'Showing your saved feedback. No new AI request was made.' : 'Your review is ready. Your original writing is preserved.' : 'Draft saved.');
  } catch (error) {
    // The review API may save the draft successfully before an AI/limit failure.
    if (error.entry) { entry = error.entry; baseVersion = entry.updated_at; persistDraft(); updateWriting(); }
    if (error.status === 409) {
      try {
        const latest = await request(`/api/journal?date=${date}`);
        if (latest.entry?.original_text === payload.original_text && latest.entry?.mood === payload.mood) {
          entry = latest.entry; baseVersion = entry.updated_at; persistDraft(); updateWriting();
        } else showConflict(latest.entry);
      } catch { /* Keep the existing local draft if the comparison cannot be loaded. */ }
    }
    status(error.message, true);
  } finally { setBusy(false); }
}

function renderCalendar(dates) {
  const first = new Date(`${month}-01T12:00:00Z`);
  $('journalMonthLabel').textContent = first.toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const today = journalDate(user.timezone);
  const written = new Set(dates);
  $('journalNextMonth').disabled = month >= today.slice(0, 7);
  $('journalPreviousMonth').disabled = month <= '1900-01';
  $('journalCalendar').innerHTML = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => `<span>${day}</span>`).join('') +
    '<span></span>'.repeat(first.getUTCDay()) + Array.from({ length: days }, (_, index) => {
      const value = `${month}-${String(index + 1).padStart(2, '0')}`;
      return `<button type="button" data-journal-date="${value}" class="${written.has(value) ? 'has-entry' : ''} ${value === today ? 'is-today' : ''}" ${value > today ? 'disabled' : ''} aria-label="${value}${written.has(value) ? ', saved writing' : ''}" ${value === today ? 'aria-current="date"' : ''}>${index + 1}</button>`;
    }).join('');
}

async function loadHistory() {
  if (!user) return;
  const sequence = ++historyRequest;
  status('Loading your writing history…');
  try {
    const result = await request(`/api/journal?month=${month}&page=${page}&search=${encodeURIComponent($('journalSearch').value.trim())}`);
    if (sequence !== historyRequest || !user) return;
    const stats = result.stats;
    $('journalStats').innerHTML = [['Journals written', stats.journals], ['Words written', stats.words], ['Corrections', stats.corrections], ['Active writing days', stats.active_days]].map(([label, value]) => `<div class="insight-card"><strong>${Number(value).toLocaleString()}</strong><span>${label}</span></div>`).join('');
    renderCalendar(result.calendar_dates);
    $('journalHistoryList').innerHTML = result.entries.length ? result.entries.map(item => `<button type="button" class="journal-history-item" data-journal-date="${item.journal_date}"><span>${escape(item.journal_date)} · ${item.word_count} words · ${escape(item.review_status)}</span><strong>${escape(item.title || 'Untitled draft')}</strong></button>`).join('') : '<p>No journals found. Your next sentence can start a habit.</p>';
    $('journalPreviousPage').disabled = page === 0;
    $('journalNextPage').disabled = (page + 1) * 30 >= result.matching_count;
    $('journalPageLabel').textContent = `Page ${page + 1} · ${result.matching_count} entries`;
    status('');
  } catch (error) { if (sequence === historyRequest) status(error.message, true); }
}

function renderUser() {
  $('journalAuth').hidden = !!user;
  $('journalWorkspace').hidden = !user;
  $('journalSignOut').hidden = !user;
  if (!user) return;
  $('journalIdentity').textContent = user.email;
  const timezones = [...new Set([DEFAULT_TIMEZONE, user.timezone, ...(Intl.supportedValuesOf?.('timeZone') || ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo'])])];
  $('journalTimezone').innerHTML = timezones.map(zone => `<option value="${escape(zone)}">${escape(zone)}</option>`).join('');
  $('journalTimezone').value = user.timezone;
}

async function openJournal() {
  if (window.ScrollMind?.pauseForJournal() === false) return;
  $('readingDashboard').hidden = true;
  $('journalPanel').hidden = false;
  $('navRead').classList.remove('active');
  $('navJournal').classList.add('active');
  if (user || busy) return;
  status('Checking your journal sign-in…');
  try {
    const result = await request('/api/journal-auth');
    user = result.user; renderUser();
    if (user) await openEntry(journalDate(user.timezone));
    else status('Sign in to save and review your private writing.');
  } catch (error) { status(error.message, true); }
}

$('navJournal').addEventListener('click', () => { void openJournal(); });
window.addEventListener('scrollmind:read', () => {
  persistDraft();
  $('journalPanel').hidden = true; $('readingDashboard').hidden = false;
  $('navJournal').classList.remove('active'); $('navRead').classList.add('active');
});
$('journalLoginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter; button.disabled = true;
  status('Signing in to your private journal…');
  try {
    const result = await post('/api/journal-auth', { action: 'login', email: $('journalEmail').value, password: $('journalPassword').value });
    user = result.user; renderUser();
    await openEntry(journalDate(user.timezone));
  } catch (error) { status(error.message, true); }
  finally { $('journalPassword').value = ''; button.disabled = false; }
});
$('journalSignOut').addEventListener('click', async () => {
  if (busy) return;
  persistDraft();
  if (storageFailed && dirty) { status('Save your draft before signing out; browser recovery storage is unavailable.', true); return; }
  setBusy(true);
  try {
    await post('/api/journal-auth', { action: 'logout' });
    user = null; date = null; entry = null; baseVersion = null; dirty = false; conflict = false; ++historyRequest;
    $('journalText').value = ''; $('journalFeedback').replaceChildren(); $('journalHistoryList').replaceChildren();
    $('journalStats').replaceChildren(); $('journalCalendar').replaceChildren(); $('journalServerText').textContent = '';
    $('journalLoginForm').reset(); renderUser();
    window.dispatchEvent(new Event('scrollmind:signout'));
    status('Signed out. Unfinished writing can be recovered when you sign in to the same account.');
  } catch (error) { status(error.message, true); }
  finally { setBusy(false); }
});
$('journalTimezone').addEventListener('change', async () => {
  if (busy || !validTimezone($('journalTimezone').value)) return;
  persistDraft(); setBusy(true);
  try {
    const result = await post('/api/journal-auth', { action: 'timezone', timezone: $('journalTimezone').value });
    user = result.user; renderUser(); month = journalDate(user.timezone).slice(0, 7);
    status('Timezone saved. Your current writing stays on its original date. Open Today’s Journal to switch dates.');
    updateWriting();
  } catch (error) { $('journalTimezone').value = user.timezone; status(error.message, true); }
  finally { setBusy(false); }
});
$('journalText').addEventListener('input', () => { dirty = true; persistDraft(); updateWriting(); });
$('journalMood').addEventListener('click', event => {
  const button = event.target.closest('[data-mood]');
  if (!button || busy) return;
  mood = mood === Number(button.dataset.mood) ? null : Number(button.dataset.mood);
  dirty = true; persistDraft(); updateWriting();
});
$('journalSave').addEventListener('click', () => { void saveEntry('save'); });
$('journalReview').addEventListener('click', () => { void saveEntry('review'); });
$('journalTodayTab').addEventListener('click', () => { void openEntry(journalDate(user.timezone)); });
$('journalHistoryTab').addEventListener('click', () => { if (!busy) { showSection(true); void loadHistory(); } });
$('journalUseSaved').addEventListener('click', () => {
  if (busy) return;
  entry = serverVersion; baseVersion = entry?.updated_at || null; mood = entry?.mood ?? null; $('journalText').value = entry?.original_text || '';
  dirty = false; conflict = false; clearRecovery(); $('journalConflict').hidden = true; updateWriting(); status('Loaded the saved version.');
});
$('journalKeepLocal').addEventListener('click', () => {
  if (busy) return;
  entry = serverVersion; baseVersion = entry?.updated_at || null; conflict = false; dirty = true; $('journalConflict').hidden = true;
  persistDraft(); updateWriting(); status('Your writing is ready to save. The next save will replace the compared version.');
});
$('journalDelete').addEventListener('click', () => { $('journalDeleteConfirm').hidden = false; $('journalConfirmDelete').focus(); });
$('journalCancelDelete').addEventListener('click', () => { $('journalDeleteConfirm').hidden = true; });
$('journalConfirmDelete').addEventListener('click', async () => {
  if (busy || !entry) return;
  setBusy(true);
  try {
    await post('/api/journal', { journal_date: date, original_text: entry.original_text, mood: entry.mood, updated_at: entry.updated_at }, 'DELETE');
    clearRecovery(); entry = null; baseVersion = null; mood = null; dirty = false; conflict = false;
    $('journalText').value = ''; $('journalConflict').hidden = true; $('journalDeleteConfirm').hidden = true;
    $('journalDraftStatus').textContent = ''; updateWriting(); status('Journal entry deleted.');
  } catch (error) { status(error.message, true); }
  finally { setBusy(false); }
});
$('journalHistory').addEventListener('click', event => {
  const button = event.target.closest('[data-journal-date]');
  if (button) { ++historyRequest; void openEntry(button.dataset.journalDate); }
});
function changeMonth(offset) {
  const value = new Date(`${month}-01T12:00:00Z`); value.setUTCMonth(value.getUTCMonth() + offset);
  month = value.toISOString().slice(0, 7); void loadHistory();
}
$('journalPreviousMonth').addEventListener('click', () => changeMonth(-1));
$('journalNextMonth').addEventListener('click', () => changeMonth(1));
$('journalPreviousPage').addEventListener('click', () => { page = Math.max(0, page - 1); void loadHistory(); });
$('journalNextPage').addEventListener('click', () => { page++; void loadHistory(); });
$('journalSearch').addEventListener('input', () => { clearTimeout(searchTimer); ++historyRequest; searchTimer = setTimeout(() => { page = 0; void loadHistory(); }, 300); });
$('journalFeedback').addEventListener('click', async event => {
  if (event.target.closest('#journalCopy')) {
    try { await navigator.clipboard.writeText(entry.corrected_text); status('Corrected English copied.'); }
    catch { status('Clipboard unavailable. You can select and copy the corrected text above.', true); }
  }
  const button = event.target.closest('[data-journal-word]');
  if (button) {
    try { window.ScrollMind.saveJournalWord(entry.ai_feedback.vocabulary[Number(button.dataset.journalWord)]); button.textContent = 'Saved to My Vocabulary'; button.disabled = true; }
    catch (error) { status(error.message, true); }
  }
});
window.addEventListener('pagehide', persistDraft);
window.addEventListener('beforeunload', event => { persistDraft(); if (dirty && storageFailed) { event.preventDefault(); event.returnValue = ''; } });
