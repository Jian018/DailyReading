/* ScrollMind AI v2 — Vanilla JS, optional Vercel API for AI batch generation. */
(() => {
  'use strict';

  const INITIAL_ARTICLES = window.SCROLLMIND_ARTICLES || [];
  let ARTICLES = INITIAL_ARTICLES;
  const STORE = 'scrollmind-ai-v1';
  const CATEGORIES = {
    all: { label: '全部知识', short: 'All Topics', icon: '✦' },
    technology: { label: 'AI / Technology', short: 'Technology', icon: '⌘' },
    psychology: { label: 'Psychology', short: 'Psychology', icon: '☯' },
    business: { label: 'Business / Money', short: 'Business', icon: '◈' },
    science: { label: 'Science / History', short: 'Science', icon: '✧' },
    growth: { label: 'Personal Growth', short: 'Growth', icon: '❋' }
  };
  const $ = (id) => document.getElementById(id);
  const escapeHTML = (text) => String(text).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const defaultState = { articleId: 'tech-01', batch: 1, highestBatch: 1, filter: 'all', saved: [], read: [], quizzes: {}, words: {}, wpm: 130, seconds: 0, theme: 'light' };

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE) || '{}');
      return {
        ...defaultState, ...raw,
        saved: Array.isArray(raw.saved) ? raw.saved : [],
        read: Array.isArray(raw.read) ? raw.read : [],
        quizzes: raw.quizzes && typeof raw.quizzes === 'object' ? raw.quizzes : {},
        words: raw.words && typeof raw.words === 'object' ? raw.words : {},
        batch: Math.max(1, Math.min(999, Number(raw.batch) || 1)),
        highestBatch: Math.max(1, Math.min(999, Number(raw.highestBatch) || Number(raw.batch) || 1)),
        wpm: Math.max(80, Math.min(260, Number(raw.wpm) || 130)),
        seconds: Math.max(0, Number(raw.seconds) || 0)
      };
    } catch { return { ...defaultState }; }
  }
  const state = loadState();
  let playing = false;
  let lastFrame = 0;
  let animation = 0;
  let ended = false;
  let activeCustom = null, visitId, visitSeconds = 0, visitWords = new Set(), completing = false, completedVisit = null, nextDailySet = null;
  let lastInteraction = performance.now(), beforeCompletionPlaying = false;
  let toastTimer = null;
  let secondsFraction = 0;
  let scrollFloat = 0;
  let unsavedSeconds = 0;
  let libraryOnlySaved = false;
  let libraryWordsMode = false;
  let currentPopup = null;
  let quiz = { active: false, index: 0, score: 0, answered: false };
  let generating = false;
  const canUseApi = location.protocol === 'https:' || location.hostname === 'localhost';

  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* file:// storage may be blocked in some browsers */ } }
  function currentArticle() { return activeCustom || ARTICLES.find((a) => a.id === state.articleId) || ARTICLES[0]; }
  function mayNavigate() { return !completing && window.ScrollMindVoice?.canNavigate() !== false; }
  function filteredArticles() { return state.filter === 'all' ? ARTICLES : ARTICLES.filter((a) => a.category === state.filter); }
  function articleWords(a) { return (a.body.match(/\b[A-Za-z]+(?:['’][A-Za-z]+)*\b/g) || []).length; }
  function formatReadTime(a) { return Math.max(1, Math.ceil(articleWords(a) / state.wpm)); }
  function toast(message) { const node = $('toast'); node.textContent = message; node.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove('show'), 2500); }

  function renderCategories() {
    $('categoryList').innerHTML = Object.entries(CATEGORIES).map(([key, cat]) => {
      const count = key === 'all' ? ARTICLES.length : ARTICLES.filter((a) => a.category === key).length;
      return `<button type="button" class="category-button ${state.filter === key ? 'active' : ''}" data-category="${key}"><span class="category-icon">${cat.icon}</span>${escapeHTML(cat.label)}<small>${count}</small></button>`;
    }).join('');
  }

  function renderStats() {
    const readNow = ARTICLES.filter(a => state.read.includes(a.id)).length;
    $('readCount').innerHTML = `${readNow}<span>/${ARTICLES.length}</span>`;
    $('quizCount').textContent = ARTICLES.filter(a => state.quizzes[a.id]).length;
    $('savedCount').textContent = state.saved.length;
    $('wordCount').textContent = Object.keys(state.words).length;
    $('timeCount').textContent = state.seconds < 60 ? `${state.seconds}s` : `${Math.floor(state.seconds / 60)}m`;
    $('statBarFill').style.width = `${(readNow / ARTICLES.length) * 100}%`;
    const regenerate = $('regenerateBtn');
    regenerate.disabled = generating || readNow < ARTICLES.length;
    regenerate.textContent = generating
      ? 'AI 正在生成 30 篇新文章…'
      : readNow === ARTICLES.length
        ? `${readNow}/${ARTICLES.length} · 重新生成所有文章`
        : `${readNow}/${ARTICLES.length}`;
  }

  function wordify(text, vocab) {
    // Match multi-word glossary entries first, then single words. No external dictionary required.
    const phrases = Object.keys(vocab).sort((a, b) => b.length - a.length).map(escapeRegex);
    const regex = new RegExp(`\\b(?:${[...phrases, "[A-Za-z]+(?:['’][A-Za-z]+)*"].join('|')})\\b`, 'gi');
    let result = '', position = 0, match;
    while ((match = regex.exec(text))) {
      result += escapeHTML(text.slice(position, match.index));
      const word = match[0];
      const highlighted = Object.prototype.hasOwnProperty.call(vocab, word.toLowerCase());
      result += `<span class="word${highlighted ? ' highlighted' : ''}" data-word="${escapeHTML(word.toLowerCase())}" tabindex="0" role="button" aria-label="查询单词 ${escapeHTML(word)}">${escapeHTML(word)}</span>`;
      position = match.index + word.length;
    }
    return result + escapeHTML(text.slice(position));
  }

  function stop() {
    playing = false;
    lastFrame = 0;
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    $('playSymbol').textContent = '▶';
    $('playBtn').setAttribute('aria-label', '继续自动滚动');
    $('liveDot').classList.remove('running');
    $('readingModeLabel').textContent = 'PAUSED READING';
    save();
  }
  function play() {
    if (!$('journalPanel').hidden || !$('pronunciationPanel').hidden) return;
    if (ended) { restartArticle(); return; }
    if (playing) return;
    closeWord();
    playing = true;
    $('playSymbol').textContent = 'Ⅱ';
    $('playBtn').setAttribute('aria-label', '暂停自动滚动');
    $('liveDot').classList.add('running');
    $('readingModeLabel').textContent = 'AUTO READING';
    lastFrame = 0;
    animation = requestAnimationFrame(tick);
  }
  function pixelsPerSecond() {
    const p = document.querySelector('.article-paragraph');
    if (!p) return state.wpm / 13;
    const style = getComputedStyle(p);
    const font = parseFloat(style.fontSize) || 20;
    const line = parseFloat(style.lineHeight) || 36;
    const usableWidth = p.clientWidth || 540;
    const wordsPerLine = Math.max(5, usableWidth / (font * 3.05));
    const pxPerWord = line / wordsPerLine;
    return (state.wpm / 60) * pxPerWord;
  }
  function tick(now) {
    if (!playing) return;
    if (lastFrame) {
      const dt = Math.min((now - lastFrame) / 1000, .08);
      const viewport = $('readingViewport');
      // Maintain a floating-point position: some browsers round scrollTop to whole pixels.
      // If the user has manually scrolled, start from that position instead.
      if (Math.abs(viewport.scrollTop - scrollFloat) > 2) scrollFloat = viewport.scrollTop;
      scrollFloat += pixelsPerSecond() * dt;
      viewport.scrollTop = scrollFloat;
      secondsFraction += dt;
      if (secondsFraction >= 1) {
        const whole = Math.floor(secondsFraction);
        state.seconds += whole;
        unsavedSeconds += whole;
        secondsFraction -= whole;
        if (unsavedSeconds >= 10) { save(); unsavedSeconds = 0; }
        renderStats();
      }
      updateProgress();
      if (atBottom()) { finishArticle(); return; }
    }
    lastFrame = now;
    animation = requestAnimationFrame(tick);
  }
  function atBottom() {
    const node = $('readingViewport');
    return node.scrollHeight - node.scrollTop - node.clientHeight <= 4;
  }
  function updateProgress() {
    const node = $('readingViewport');
    const max = Math.max(1, node.scrollHeight - node.clientHeight);
    $('progressFill').style.width = `${Math.min(100, Math.max(0, node.scrollTop / max * 100))}%`;
  }
  function finishArticle() {
    if (ended) return;
    ended = true;
    stop();
    $('finishNotice').classList.remove('hidden');
    $('finishSubtitle').textContent = '可以继续复习，准备好时再完成这篇。';
  }
  function requestCompletion() {
    if (!mayNavigate() || $('completionDialog').open) return;
    beforeCompletionPlaying = playing;
    if (playing) stop();
    const voice = window.ScrollMindVoice?.snapshot();
    $('completionWarning').textContent = voice?.pending
      ? voice.pending + ' 项发音纠正尚未完成。你仍可确认完成阅读。'
      : 'Reading Completed 和 Pronunciation Completed 独立记录。';
    $('completionStatus').textContent = '';
    $('completionDialog').showModal();
  }
  function showCompletion(record) {
    $('readingCompletionState').textContent = 'Reading Completed · ' +
      (record.pronunciation_completed ? 'Pronunciation Completed' : 'Pronunciation Incomplete');
  }
  async function confirmCompletion() {
    if (completing || window.ScrollMindVoice?.canNavigate() === false) return;
    const article = currentArticle();
    if (!article) return;
    completing = true;
    beforeCompletionPlaying = false;
    $('completionConfirm').disabled = true; $('completionCancel').disabled = true;
    stop();
    const voice = window.ScrollMindVoice?.snapshot() || { seconds: 0, completed: false, recordings: [] };
    const { recordings, ...report } = voice;
    const batch = article.custom ? null : article.batch || state.batch;
    try {
      $('completionStatus').textContent = '正在保存学习记录…';
      if (!completedVisit) {
        completedVisit = await window.ScrollMindLearning.complete(visitId, {
          article_id: article.id, title: article.title, batch_no: batch,
          reading_seconds: Math.min(86400, Math.round(visitSeconds + voice.seconds)),
          pronunciation_completed: voice.completed,
          payload: { voice: report, vocabulary: [...visitWords].map(word => ({ word, ...state.words[word] })),
            ...(article.custom ? { articleBody: article.body } : {}) }
        }, recordings);
        window.ScrollMindVoice?.markArchived(completedVisit.owner, visitId);
      }
      showCompletion(completedVisit);
      if (batch !== null) await recordArticleRead(article.id, batch);
      let next, nextCustom;
      if (article.custom) nextCustom = window.ScrollMindLearning.nextCustom(article.id);
      else if (batch === state.batch) {
        const items = filteredArticles();
        const index = items.findIndex(item => item.id === article.id);
        if (items.length > 1 && index >= 0) next = items[(index + 1) % items.length];
      }
      if (nextCustom) renderCustom(nextCustom);
      else if (next) renderArticle(next.id);
      else toast('已保存完成记录。你可以留在这篇继续复习。');
      $('completionDialog').close();
    } catch (error) {
      $('completionStatus').textContent = error.message || '保存或加载失败，请重试。';
    } finally {
      completing = false;
      $('completionConfirm').disabled = false; $('completionCancel').disabled = false;
    }
  }
  function restartArticle() {
    ended = false;
    $('finishNotice').classList.add('hidden');
    $('readingViewport').scrollTop = 0;
    scrollFloat = 0;
    updateProgress();
    play();
  }

  function renderArticle(id, override = null) {
    stop();
    closeWord();
    ended = false;
    $('finishNotice').classList.add('hidden');
    activeCustom = override;
    const article = override || ARTICLES.find((a) => a.id === id) || ARTICLES[0];
    if (!override) state.articleId = article.id;
    if (!override && state.filter !== 'all' && state.filter !== article.category) state.filter = 'all';
    const category = article.custom ? { label: 'Custom Article' } : CATEGORIES[article.category];
    visitId = globalThis.crypto.randomUUID(); visitSeconds = 0; visitWords = new Set(); completedVisit = null;
    lastInteraction = performance.now();
    $('readingCompletionState').textContent = '';
    $('readingContent').innerHTML = `
      <div class="story-meta"><span class="story-pill">${escapeHTML(category.label.toUpperCase())}</span><span class="story-duration">${articleWords(article)} WORDS · ~${formatReadTime(article)} MIN READ · B1</span></div>
      <h2>${escapeHTML(article.title)}</h2>
      <p class="story-subtitle">${escapeHTML(article.subtitle)}</p>
      <div class="story-divider"></div>
      ${article.body.trim().split(/\n\s*\n/).map((p) => `<p class="article-paragraph">${wordify(p, article.vocab)}</p>`).join('')}
      <p class="story-takeaway">READING PROMPT · Can you explain the main idea of this article in one sentence?</p>`;
    $('readingViewport').scrollTop = 0;
    scrollFloat = 0;
    $('referenceLink').closest('.reference-card').classList.toggle('hidden', !article.source);
    if (article.source) {
      $('referenceLink').href = article.source.url;
      $('referenceLink').textContent = `${article.source.name} ↗`;
    }
    $('bookmarkBtn').classList.toggle('active', state.saved.includes(id));
    $('bookmarkBtn').textContent = state.saved.includes(id) ? '♥' : '♡';
    $('bookmarkBtn').setAttribute('aria-pressed', String(state.saved.includes(id)));
    renderCategories();
    renderVocabulary(article);
    $('quizCard').classList.toggle('hidden', !article.quiz.length);
    $('finishQuizBtn').hidden = !article.quiz.length;
    quiz = { active: false, index: 0, score: 0, answered: false };
    renderQuizIntro();
    updateProgress();
    save();
    window.dispatchEvent(new Event('scrollmind:article'));
    play();
  }

  function renderCustom(item) {
    renderArticle(item.id, { id: item.id, custom: true, title: item.title.trim() || 'Untitled Article',
      body: item.content, subtitle: '', vocab: {}, quiz: [] });
  }

  function renderVocabulary(article) {
    $('vocabList').innerHTML = Object.entries(article.vocab).map(([word, meaning]) => `
      <button type="button" class="vocab-row" data-vocab="${escapeHTML(word)}"><strong>${escapeHTML(word)}</strong><span>${escapeHTML(meaning)} ↗</span></button>`).join('');
  }
  function toggleBookmark() {
    const id = currentArticle().id;
    if (state.saved.includes(id)) { state.saved = state.saved.filter((x) => x !== id); toast('已取消收藏'); }
    else { state.saved.push(id); toast('文章已加入收藏'); }
    save(); renderStats();
    $('bookmarkBtn').classList.toggle('active', state.saved.includes(id));
    $('bookmarkBtn').textContent = state.saved.includes(id) ? '♥' : '♡';
    $('bookmarkBtn').setAttribute('aria-pressed', String(state.saved.includes(id)));
  }

  function showWord(word, anchor) {
    stop();
    const article = currentArticle();
    const meaning = article.vocab[word.toLowerCase()] || state.words[word.toLowerCase()]?.meaning || null;
    currentPopup = { word: word.toLowerCase(), meaning };
    $('popupWord').textContent = word;
    $('popupMeaning').textContent = meaning || '这不是本篇的预设重点词汇。可点击右下角的在线词典查看中文释义（需要网络）。';
    $('onlineDictionary').href = 'https://dictionary.cambridge.org/dictionary/english-chinese-simplified/' + encodeURIComponent(word.toLowerCase());
    $('saveWordBtn').textContent = Object.hasOwn(state.words, word.toLowerCase()) ? '✓ 已收藏' : '＋ 收藏单词';
    const popup = $('wordPopup');
    popup.classList.remove('hidden');
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 322, rect.left));
    const top = rect.bottom + 12 + 180 < window.innerHeight ? rect.bottom + 12 : Math.max(12, rect.top - 190);
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  }
  function closeWord() { $('wordPopup').classList.add('hidden'); currentPopup = null; }
  function saveWord() {
    if (!currentPopup) return;
    const { word, meaning } = currentPopup;
    state.words[word] = { meaning: meaning || '待查', savedAt: new Date().toISOString() };
    visitWords.add(word);
    save(); renderStats(); $('saveWordBtn').textContent = '✓ 已收藏'; toast('已加入本地单词本');
  }

  function renderQuizIntro() {
    const previous = state.quizzes[state.articleId];
    $('quizArea').innerHTML = `<p class="card-intro">每篇有 2 道理解题，帮你确认是否真的读懂。</p>${previous ? `<p class="quiz-feedback">上次得分：<strong>${previous.score} / ${previous.total}</strong></p>` : ''}<button type="button" class="quiz-start" data-quiz-start="1">${previous ? '重新挑战理解测验 ↗' : '开始理解测验 ↗'}</button>`;
  }
  function startQuiz() {
    if (!currentArticle().quiz.length) return;
    stop(); closeWord();
    quiz = { active: true, index: 0, score: 0, answered: false };
    renderQuizQuestion();
    $('quizCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function renderQuizQuestion() {
    const a = currentArticle();
    const q = a.quiz[quiz.index];
    if (!q) return finishQuiz();
    quiz.answered = false;
    $('quizArea').innerHTML = `<p class="card-intro">QUESTION ${quiz.index + 1} / ${a.quiz.length}</p><p class="quiz-question">${escapeHTML(q.q)}</p>${q.options.map((opt, i) => `<button type="button" class="quiz-option" data-choice="${i}">${String.fromCharCode(65 + i)}. ${escapeHTML(opt)}</button>`).join('')}<div id="quizFeedback"></div>`;
  }
  function chooseAnswer(index) {
    if (!quiz.active || quiz.answered) return;
    const q = currentArticle().quiz[quiz.index];
    quiz.answered = true;
    const correct = index === q.correct;
    if (correct) quiz.score++;
    for (const el of $('quizArea').querySelectorAll('[data-choice]')) {
      const indexOfEl = Number(el.dataset.choice);
      el.disabled = true;
      if (indexOfEl === q.correct) el.classList.add('correct');
      else if (indexOfEl === index) el.classList.add('wrong');
    }
    $('quizFeedback').innerHTML = `<div class="quiz-feedback"><strong>${correct ? '✓ Correct!' : '✕ Not quite.'}</strong> ${escapeHTML(q.reason)}</div><button type="button" class="quiz-next" data-quiz-next="1">${quiz.index + 1 === currentArticle().quiz.length ? '查看成绩 →' : '下一道题 →'}</button>`;
  }
  function advanceQuiz() { if (!quiz.answered) return; quiz.index++; renderQuizQuestion(); }
  function finishQuiz() {
    const a = currentArticle();
    state.quizzes[a.id] = { score: quiz.score, total: a.quiz.length, at: new Date().toISOString() };
    save(); renderStats();
    quiz.active = false;
    $('quizArea').innerHTML = `<div class="quiz-score">${quiz.score} / ${a.quiz.length} ✓</div><p class="card-intro" style="margin:11px 0 15px">${quiz.score === a.quiz.length ? 'Great work! 你已经理解这篇文章的主要意思。' : '有收获！可以回顾文章后再挑战。'}</p><button type="button" class="quiz-start" data-quiz-start="1">再次挑战</button><button type="button" class="quiz-next" data-next-article="1">阅读下一篇 →</button>`;
  }

  function openLibrary(savedOnly = false, wordsOnly = false) {
    if (!mayNavigate()) return;
    libraryOnlySaved = savedOnly;
    libraryWordsMode = wordsOnly;
    $('librarySearch').value = '';
    $('libraryFilter').value = 'all';
    $('libraryTitle').textContent = wordsOnly ? '你的英文生词本' : savedOnly ? '当前批次的收藏文章' : `Batch ${state.batch} · 探索 30 篇文章`;
    $('librarySearch').placeholder = wordsOnly ? '搜索英文单词或中文意思…' : '搜索主题、英文标题、关键词…';
    $('libraryFilter').classList.toggle('hidden', wordsOnly);
    renderLibrary();
    const dialog = $('libraryDialog');
    if (!dialog.open) dialog.showModal();
    $('librarySearch').focus();
  }
  function renderLibrary() {
    const query = $('librarySearch').value.trim().toLowerCase();
    if (libraryWordsMode) {
      const items = Object.entries(state.words).filter(([word, info]) => `${word} ${info.meaning || ''}`.toLowerCase().includes(query));
      $('libraryResultCount').textContent = `显示 ${items.length} / ${Object.keys(state.words).length} 个单词`;
      $('libraryItems').innerHTML = items.length ? items.map(([word, info]) => `<div class="library-item"><span><small>MY VOCABULARY</small><strong>${escapeHTML(word)}</strong><small>${escapeHTML(info.meaning || '待查')}</small></span><button class="delete-word" data-remove-word="${escapeHTML(word)}" type="button">移除 ×</button></div>`).join('') : '<p class="library-empty">暂无生词。阅读时点击英文单词，再选择「收藏单词」。</p>';
      return;
    }
    const filter = $('libraryFilter').value;
    const items = ARTICLES.filter((a) => {
      if (libraryOnlySaved && !state.saved.includes(a.id)) return false;
      if (filter !== 'all' && a.category !== filter) return false;
      return `${a.title} ${a.subtitle} ${a.body} ${CATEGORIES[a.category].label}`.toLowerCase().includes(query);
    });
    $('libraryResultCount').textContent = `显示 ${items.length} / ${ARTICLES.length} 篇`;
    $('libraryItems').innerHTML = items.length ? items.map((a) => `
      <button type="button" class="library-item" data-open-article="${a.id}"><span><small>${escapeHTML(CATEGORIES[a.category].label.toUpperCase())} · ${articleWords(a)} words</small><strong>${escapeHTML(a.title)}</strong><small>${escapeHTML(a.subtitle)}</small></span><span class="library-status">${state.read.includes(a.id) ? '● 已读' : '阅读 →'}</span></button>`).join('') : '<p class="library-empty">暂时没有符合条件的文章。换个关键词试试。</p>';
  }
  function changeCategory(key) {
    if (!mayNavigate()) return;
    window.dispatchEvent(new Event('scrollmind:read'));
    if (!CATEGORIES[key]) return;
    state.filter = key;
    const items = filteredArticles();
    if (items.length) renderArticle(items[0].id);
    renderCategories();
    toast(key === 'all' ? '已切换到全部主题' : `正在探索 ${CATEGORIES[key].label}`);
  }

  // --- One shared set of 30 articles and one shared completion count in Supabase. ---
  function isBatchComplete() {
    return ARTICLES.length === 30 && ARTICLES.every(a => state.read.includes(a.id));
  }
  async function getPublishedBatch(number) {
    const response = await fetch(`/api/batch?number=${number}`, { credentials: 'same-origin' });
    if (response.status === 404) return null;
    if (response.status === 202) return 'generating';
    if (!response.ok) throw new Error('服务器无法读取文章，稍后再试。');
    const data = await response.json();
    if (!Array.isArray(data.articles) || data.articles.length !== 30) throw new Error('文章批次不完整。');
    return data.articles;
  }
  async function getLatestPublishedBatch() {
    const response = await fetch('/api/batch?latest=1', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('服务器无法读取共享文章。');
    const data = await response.json();
    if (!Number.isInteger(data.batch) || !Array.isArray(data.articles) || data.articles.length !== 30) {
      throw new Error('共享文章资料不完整。');
    }
    return { number: data.batch, articles: data.articles };
  }
  function applySharedProgress(read) {
    const currentIds = new Set(ARTICLES.map(article => article.id));
    const validRead = Array.isArray(read) ? read.filter(id => currentIds.has(id)) : [];
    state.read = state.read.filter(id => !currentIds.has(id)).concat(validRead);
    save();
    renderStats();
    if ($('libraryDialog').open) renderLibrary();
  }
  async function syncSharedProgress() {
    if (!canUseApi) return;
    const response = await fetch(`/api/progress?batch=${state.batch}`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error('无法同步阅读进度。');
    applySharedProgress((await response.json()).read);
  }
  async function recordArticleRead(articleId, batch = state.batch) {
    if (!canUseApi) {
      if (!state.read.includes(articleId)) state.read.push(articleId);
      save();
      renderStats();
      return;
    }
    const response = await fetch('/api/progress', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch, articleId })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '无法保存阅读进度。');
    if (batch === state.batch) applySharedProgress(data.read);
  }
  async function switchBatch(number, articles, explicit = false) {
    if (!Array.isArray(articles) || articles.length !== 30 || !mayNavigate()) return false;
    const currentVisit = visitId;
    const response = await fetch('/api/progress?batch=' + number);
    if (!response.ok) throw new Error('无法同步阅读进度。');
    const { read } = await response.json();
    if (!mayNavigate() || visitId !== currentVisit || (!explicit && activeCustom)) return false;
    stop();
    ARTICLES = articles;
    state.batch = number;
    state.highestBatch = Math.max(state.highestBatch, number);
    state.filter = 'all';
    applySharedProgress(read);
    state.articleId = articles.find(a => a.id === state.articleId)?.id || articles[0].id;
    renderStats();
    renderArticle(state.articleId);
    nextDailySet = null;
    $('newDaily').hidden = true;
    return true;
  }
  async function loadLatestSharedArticles(initial = false) {
    if (!canUseApi) return false;
    const latest = await getLatestPublishedBatch();
    if (latest.number === state.batch && ARTICLES !== INITIAL_ARTICLES) {
      await syncSharedProgress();
      return false;
    }
    if (initial && latest.number === state.batch && !activeCustom) return switchBatch(latest.number, latest.articles);
    if (initial && state.batch > 1 && ARTICLES === INITIAL_ARTICLES && !activeCustom) {
      const current = await getPublishedBatch(state.batch);
      if (Array.isArray(current)) await switchBatch(state.batch, current);
    }
    if (latest.number === state.batch) return false;
    nextDailySet = latest;
    $('newDaily').hidden = false;
    if (ARTICLES === INITIAL_ARTICLES && state.batch === 1) await syncSharedProgress();
    return false;
  }
  async function waitForBatch(number) {
    for (let i = 0; i < 36; i++) {
      await new Promise(resolve => setTimeout(resolve, 8000));
      const result = await getPublishedBatch(number);
      if (Array.isArray(result)) return result;
      if (result === null) break;
    }
    throw new Error('新文章还没准备好，请稍后再试。');
  }
  async function regenerateAllArticles() {
    const next = state.batch + 1;
    let articles = await getPublishedBatch(next);
    if (articles === 'generating') articles = await waitForBatch(next);
    if (!Array.isArray(articles)) {
      const response = await fetch('/api/generate', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nextBatch: next })
      });
      const data = await response.json();
      if (response.status === 202) articles = await waitForBatch(next);
      else if (!response.ok) throw new Error(data.error || '新文章生成失败');
      else articles = await getPublishedBatch(next);
    }
    if (!Array.isArray(articles)) throw new Error('生成结束，但服务器暂未返回可阅读的文章。');
    nextDailySet = { number: next, articles };
    $('newDaily').hidden = false;
    toast('新文章已准备好。点击 Open new daily set 打开。');
  }
  async function signInAdmin(event) {
    event.preventDefault();
    const button = $('adminLoginBtn');
    button.disabled = true;
    $('adminMessage').textContent = '正在验证管理员身份…';
    try {
      const response = await fetch('/api/auth', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('adminPassword').value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '密码验证失败');
      $('adminPassword').value = '';
      $('adminDialog').close();
      generating = true;
      renderStats();
      await regenerateAllArticles();
    } catch (error) {
      $('adminMessage').textContent = error.message;
      if (!$('adminDialog').open) $('adminDialog').showModal();
      toast(error.message);
    }
    finally {
      try { await fetch('/api/auth', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) }); } catch {}
      generating = false;
      button.disabled = false;
      renderStats();
    }
  }

  function bindEvents() {
    $('categoryList').addEventListener('click', (event) => { const target = event.target.closest('[data-category]'); if (target) changeCategory(target.dataset.category); });
    $('navRead').addEventListener('click', () => { changeCategory('all'); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('navSaved').addEventListener('click', () => openLibrary(true));
    $('navLibrary').addEventListener('click', () => openLibrary(false));
    $('navWords').addEventListener('click', () => openLibrary(false, true));
    $('closeLibraryBtn').addEventListener('click', () => $('libraryDialog').close());
    $('librarySearch').addEventListener('input', renderLibrary);
    $('libraryFilter').addEventListener('change', renderLibrary);
    $('libraryItems').addEventListener('click', (event) => {
      if (!mayNavigate()) return;
      const remove = event.target.closest('[data-remove-word]');
      if (remove) { delete state.words[remove.dataset.removeWord]; save(); renderStats(); renderLibrary(); toast('单词已移除'); return; }
      const target = event.target.closest('[data-open-article]');
      if (!target) return;
      $('libraryDialog').close();
      window.dispatchEvent(new Event('scrollmind:read'));
      renderArticle(target.dataset.openArticle);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('playBtn').addEventListener('click', () => playing ? stop() : play());
    $('speedSlider').addEventListener('input', (event) => {
      state.wpm = Number(event.target.value); $('speedValue').textContent = state.wpm;
      const duration = $('readingContent').querySelector('.story-duration');
      if (duration) duration.textContent = `${articleWords(currentArticle())} WORDS · ~${formatReadTime(currentArticle())} MIN READ · B1`;
      save();
    });
    $('bookmarkBtn').addEventListener('click', toggleBookmark);
    $('restartBtn').addEventListener('click', restartArticle);
    $('nextBtn').addEventListener('click', requestCompletion);
    $('finishNextBtn').addEventListener('click', requestCompletion);
    $('completionConfirm').addEventListener('click', () => void confirmCompletion());
    $('completionCancel').addEventListener('click', () => $('completionDialog').close());
    $('completionDialog').addEventListener('cancel', event => { if (completing) event.preventDefault(); });
    $('completionDialog').addEventListener('close', () => {
      if (beforeCompletionPlaying) { beforeCompletionPlaying = false; play(); }
    });
    $('newDaily').addEventListener('click', async () => {
      if (!nextDailySet) return;
      try { await switchBatch(nextDailySet.number, nextDailySet.articles, true); }
      catch (error) { toast(error.message); }
    });
    const activity = () => { lastInteraction = performance.now(); };
    for (const event of ['pointerdown', 'keydown', 'scroll']) $('readingDashboard').addEventListener(event, activity, { capture: true, passive: true });
    setInterval(() => {
      if (!document.hidden && !$('readingDashboard').hidden && $('pronunciationPanel').hidden &&
          !$('completionDialog').open && !$('libraryDialog').open && !$('articleLibrary').open &&
          (playing || performance.now() - lastInteraction < 45_000)) visitSeconds++;
    }, 1000);
    $('finishQuizBtn').addEventListener('click', startQuiz);
    $('readingContent').addEventListener('click', (event) => { const word = event.target.closest('[data-word]'); if (word) showWord(word.dataset.word, word); });
    $('readingContent').addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-word]')) {
        event.preventDefault(); showWord(event.target.dataset.word, event.target);
      }
    });
    $('readingViewport').addEventListener('scroll', () => {
      if (!$('pronunciationPanel').hidden) return;
      updateProgress();
      if (!ended && atBottom()) finishArticle();
    }, { passive: true });
    $('vocabList').addEventListener('click', (event) => { const node = event.target.closest('[data-vocab]'); if (node) showWord(node.dataset.vocab, node); });
    $('closeWordBtn').addEventListener('click', closeWord);
    $('saveWordBtn').addEventListener('click', saveWord);
    document.addEventListener('pointerdown', (event) => {
      if (!$('wordPopup').classList.contains('hidden') && !event.target.closest('#wordPopup') && !event.target.closest('[data-word]') && !event.target.closest('[data-vocab]')) closeWord();
    });
    $('quizArea').addEventListener('click', (event) => {
      const start = event.target.closest('[data-quiz-start]'); if (start) return startQuiz();
      const choice = event.target.closest('[data-choice]'); if (choice) return chooseAnswer(Number(choice.dataset.choice));
      const advance = event.target.closest('[data-quiz-next]'); if (advance) return advanceQuiz();
      const next = event.target.closest('[data-next-article]'); if (next) return requestCompletion();
    });
    $('regenerateBtn').addEventListener('click', () => {
      if (!isBatchComplete() || generating) return;
      if (!canUseApi) { toast('先上传网站到 Vercel，才能重新生成文章'); return; }
      $('adminLoginForm').reset();
      $('adminMessage').textContent = '密码只在这次重新生成时验证，不会保存在浏览器中。';
      $('adminDialog').showModal();
      $('adminPassword').focus();
    });
    $('adminLoginForm').addEventListener('submit', signInAdmin);
    $('closeAdminBtn').addEventListener('click', () => $('adminDialog').close());
    $('themeBtn').addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; document.body.classList.toggle('dark', state.theme === 'dark'); save(); });
    document.addEventListener('keydown', (event) => {
      if (!$('pronunciationPanel').hidden) return;
      if (event.code !== 'Space' || event.repeat || $('libraryDialog').open || !['BODY', 'MAIN'].includes(document.activeElement.tagName)) return;
      event.preventDefault(); playing ? stop() : play();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && playing) stop();
      if (!document.hidden && canUseApi && !generating) {
        void loadLatestSharedArticles().catch(() => {});
      }
    });
    window.addEventListener('pagehide', save);
    window.addEventListener('scrollmind:signout', () => {
      if (activeCustom?.custom) { renderArticle(state.articleId); stop(); }
    });
  }

  async function init() {
    if (!ARTICLES.length) { $('readingContent').textContent = '文章未能加载，请确认 content.js 与 index.html 在同一个文件夹。'; return; }
    if (canUseApi) state.read = [];
    document.body.classList.toggle('dark', state.theme === 'dark');
    $('speedSlider').value = state.wpm;
    $('speedValue').textContent = state.wpm;
    bindEvents();
    renderStats();
    renderArticle(currentArticle().id);
    if (canUseApi) {
      try { await loadLatestSharedArticles(true); }
      catch (error) { toast(error.message); }
      window.setInterval(() => {
        if (!document.hidden && !generating) void loadLatestSharedArticles().catch(() => {});
      }, 30000);
    } else if (state.batch > 1) {
      state.batch = 1;
      state.articleId = INITIAL_ARTICLES[0].id;
      save();
    }
  }
  window.ScrollMind = {
    pronunciationArticle() { const article = currentArticle(); return { ...article, batch: article.custom ? null : article.batch || state.batch }; },
    pauseForPronunciation() { const wasPlaying = playing; stop(); closeWord(); return wasPlaying; },
    resumeAfterPronunciation() { if (!ended) play(); },
    pauseForJournal() { if (!mayNavigate()) return false; stop(); closeWord(); window.dispatchEvent(new Event('scrollmind:journal')); return true; },
    requestCompletion,
    openDailyLibrary() { openLibrary(); },
    openCustom(item) {
      if (!mayNavigate()) return false;
      window.dispatchEvent(new Event('scrollmind:read'));
      renderCustom(item); window.scrollTo(0, 0); return true;
    },
    async reviewReading(record, audio) {
      if (!mayNavigate()) throw new Error('请先结束正在进行的录音。');
      const batch = record.batch_no;
      if (batch === null) {
        if (!record.payload.articleBody) throw new Error('找不到自定义文章的历史版本。');
        this.openCustom({ id: record.article_id, title: record.title, content: record.payload.articleBody });
      } else {
        const articles = batch === state.batch ? ARTICLES : await getPublishedBatch(batch);
        const article = Array.isArray(articles) && articles.find(item => item.id === record.article_id);
        if (!article || !mayNavigate()) throw new Error('暂时无法加载这篇文章，学习记录已保留。');
        window.dispatchEvent(new Event('scrollmind:read'));
        renderArticle(article.id, batch === state.batch ? null : { ...article, batch });
      }
      showCompletion(record);
      window.ScrollMindVoice?.restore(record.payload, audio, record.archiveOwner, record.id);
    },
    saveJournalWord(item) {
      const word = item.word.trim().toLowerCase();
      if (!word || word.length > 100) throw new Error('Invalid vocabulary word.');
      Object.defineProperty(state.words, word, { enumerable: true, configurable: true, writable: true,
        value: { meaning: item.meaning_cn, phonetic: item.phonetic, example: item.example_sentence,
          exampleTranslation: item.example_translation_cn, source: 'journal', savedAt: new Date().toISOString() } });
      save(); renderStats(); toast('已加入 My Vocabulary（本机保存）');
    }
  };
  void init();
})();
