import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { DEFAULT_TIMEZONE, journalDate, validTimezone, wordCount } from '../journal-shared.js';

const source = (await readFile(new URL('../journal.js', import.meta.url), 'utf8')).replace(/^import[^\n]+\n/, '');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const alice = { id: 'alice', email: 'alice@example.com', timezone: DEFAULT_TIMEZONE };
const day = journalDate();
const stamp = index => `2026-11-30T01:02:03.${String(index).padStart(6, '0')}+00:00`;
const stored = (text, version) => ({ id: 'entry', journal_date: day, original_text: text, mood: null, title: '', updated_at: version, review_status: 'draft', ai_feedback: null });

function element(hidden = false) {
  const listeners = new Map();
  return { hidden, value: '', innerHTML: '', textContent: '', disabled: false, attributes: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(name, callback) { listeners.set(name, callback); },
    setAttribute(name, value) { this.attributes[name] = value; },
    replaceChildren() { this.innerHTML = ''; }, focus() {}, reset() {},
    async trigger(name, event = {}) { await listeners.get(name)?.({ preventDefault() {}, ...event }); }
  };
}

function client({ recovery = new Map(), record = null, account = alice, failReview = false, failStorage = false, initialSignedIn = true, failLogin = false } = {}) {
  const elements = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(match => [match[1], element(/\bhidden\b/.test(match[0]))]));
  const windowEvents = new Map();
  const requests = [];
  let version = 20;
  let signedIn = initialSignedIn;
  const context = {
    document: { getElementById: id => elements.get(id), querySelectorAll: () => [] },
    window: { addEventListener(name, fn) { windowEvents.set(name, fn); }, ScrollMind: { pauseForJournal() {} } },
    navigator: { clipboard: { writeText: async () => {} } },
    localStorage: { getItem: key => recovery.get(key) || null, removeItem: key => recovery.delete(key), setItem(key, value) { if (failStorage) throw new Error('Storage blocked'); recovery.set(key, value); } },
    DEFAULT_TIMEZONE, journalDate, validTimezone, wordCount, Intl, Date, setTimeout, clearTimeout,
    fetch: async (path, options) => {
      const body = options.body ? JSON.parse(options.body) : null;
      requests.push({ path, body });
      let data; let status = 200;
      if (path === '/api/journal-auth') {
        if (body?.action === 'login') {
          if (failLogin) { status = 401; data = { error: 'Email or password is incorrect.' }; }
          else { signedIn = true; data = { user: account }; }
        } else {
          if (body?.action === 'logout') signedIn = false;
          data = { user: signedIn ? account : null };
        }
      }
      else if (path.includes('?date=')) data = { entry: record };
      else if (body) {
        if (body.updated_at !== (record?.updated_at || null)) { status = 409; data = { error: 'Entry changed' }; }
        else {
          record = stored(body.original_text, stamp(version++)); record.mood = body.mood;
          data = { entry: record };
          if (body.action === 'review' && failReview) { status = 502; data.error = 'AI unavailable. Your draft is safe.'; }
        }
      } else data = { entries: [], calendar_dates: [], matching_count: 0, stats: { journals: 0, words: 0, corrections: 0, active_days: 0 } };
      return { ok: status < 400, status, json: async () => data };
    }
  };
  vm.runInNewContext(source, context, { filename: 'journal.js' });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const trigger = async (id, event, payload) => { await elements.get(id).trigger(event, payload); await flush(); };
  return { elements, recovery, requests, windowEvents, record: () => record, trigger,
    async open() { await trigger('navJournal', 'click'); },
    async write(value) { elements.get('journalText').value = value; await trigger('journalText', 'input'); } };
}

test('a recovered conflict stays unresolved across reloads until the user explicitly compares versions', async () => {
  const key = `scrollmind-journal:alice:${day}`;
  const recovery = new Map([[key, JSON.stringify({ original_text: 'My local writing.', mood: null, updated_at: stamp(1) })]]);
  const record = stored('Newer writing on another device.', stamp(2));
  const first = client({ recovery, record }); await first.open();
  assert.equal(first.elements.get('journalConflict').hidden, false);
  assert.equal(first.elements.get('journalSave').disabled, true);
  assert.equal(JSON.parse(recovery.get(key)).updated_at, stamp(1), 'comparison must not silently advance a stale draft’s base version');
  const reloaded = client({ recovery, record }); await reloaded.open();
  assert.equal(reloaded.elements.get('journalConflict').hidden, false);
  assert.equal(reloaded.elements.get('journalText').value, 'My local writing.');
  await reloaded.trigger('journalKeepLocal', 'click');
  assert.equal(JSON.parse(recovery.get(key)).updated_at, stamp(2));
  await reloaded.trigger('journalSave', 'click');
  assert.equal(reloaded.record().original_text, 'My local writing.');
  assert.equal(recovery.has(key), false);
});

test('review failures retain saved versions and recover subsequent unfinished writing without a false conflict', async () => {
  const first = client({ failReview: true }); await first.open();
  await first.write('I wrote a sentence.');
  await first.trigger('journalReview', 'click');
  assert.match(first.elements.get('journalStatus').textContent, /draft is safe/);
  assert.equal(first.elements.get('journalText').value, 'I wrote a sentence.');
  await first.write('I wrote another unfinished sentence.');
  const reloaded = client({ recovery: first.recovery, record: first.record() }); await reloaded.open();
  assert.equal(reloaded.elements.get('journalText').value, 'I wrote another unfinished sentence.');
  assert.equal(reloaded.elements.get('journalConflict').hidden, true);
  assert.equal(reloaded.elements.get('journalSave').disabled, false);
});

test('local drafts are isolated per account and signing out clears private content from the UI', async () => {
  const recovery = new Map([[`scrollmind-journal:alice:${day}`, JSON.stringify({ original_text: 'Private Alice draft.', mood: null, updated_at: null })]]);
  const bob = client({ recovery, account: { ...alice, id: 'bob', email: 'bob@example.com' } }); await bob.open();
  assert.equal(bob.elements.get('journalText').value, '');
  await bob.write('Bob writes.');
  await bob.trigger('journalSignOut', 'click');
  assert.equal(bob.elements.get('journalText').value, '');
  assert.equal(bob.elements.get('journalWorkspace').hidden, true);
  assert.equal(bob.elements.get('journalAuth').hidden, false);
  assert.ok(recovery.has(`scrollmind-journal:bob:${day}`));
  assert.ok(recovery.has(`scrollmind-journal:alice:${day}`));
});

test('storage failure warns before leaving and blocks sign-out until the draft is saved', async () => {
  const active = client({ failStorage: true }); await active.open(); await active.write('A sentence.');
  let prevented = false;
  active.windowEvents.get('beforeunload')({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
  await active.trigger('journalSignOut', 'click');
  assert.equal(active.elements.get('journalWorkspace').hidden, false);
  assert.match(active.elements.get('journalStatus').textContent, /Save your draft before signing out/);
  await active.trigger('journalSave', 'click');
  await active.trigger('journalSignOut', 'click');
  assert.equal(active.elements.get('journalWorkspace').hidden, true);
});

test('password login opens the private editor and clears the password after success or failure', async () => {
  for (const failLogin of [false, true]) {
    const active = client({ initialSignedIn: false, failLogin }); await active.open();
    assert.equal(active.elements.get('journalAuth').hidden, false);
    active.elements.get('journalEmail').value = 'alice@example.com';
    active.elements.get('journalPassword').value = 'test-only-password';
    const button = element();
    await active.trigger('journalLoginForm', 'submit', { submitter: button });
    assert.equal(active.elements.get('journalPassword').value, '');
    assert.equal(button.disabled, false);
    assert.equal(active.elements.get('journalWorkspace').hidden, failLogin);
    assert.equal(active.elements.get('journalAuth').hidden, !failLogin);
    assert.equal(active.requests.filter(request => request.body?.action === 'login').length, 1);
    assert.ok([...active.recovery.values()].every(value => !value.includes('test-only-password')));
    if (failLogin) assert.match(active.elements.get('journalStatus').textContent, /password is incorrect/);
  }
});
