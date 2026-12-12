import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../browser-settings.js', import.meta.url), 'utf8');
function settings(localStorage, sessionStorage, controls = {}) {
  let storage;
  const notice = { textContent: '' };
  const window = { sessionStorage, location: { pathname: '/demo' }, crypto: globalThis.crypto,
    get localStorage() {
      if (!localStorage) throw new Error('blocked');
      return localStorage;
    },
    addEventListener(name, listen) { if (name === 'storage') storage = listen; },
  };
  runInNewContext(source, { window, document: { getElementById: id => id === 'storage-alert' ? notice : controls[id] } });
  return { store: window.PatchlingSettings, notice, storage };
}

test('blocked storage keeps this tab usable and forgets the key on sign-out', () => {
  const { store, notice } = settings(null);
  assert.equal(store.getItem('ngpt_key'), null);
  store.setItem('ngpt_key', 'temporary');
  assert.equal(store.getItem('ngpt_key'), 'temporary');
  assert.match(notice.textContent, /reload/);
  store.removeItem('ngpt_key');
  assert.equal(store.getItem('ngpt_key'), null);
  assert.match(notice.textContent, /this tab/);
  assert.doesNotMatch(notice.textContent, /temporary/);
});

test('temporary changes give way to a later account change in another tab', () => {
  const db = { getItem: () => 'saved', setItem() { throw new Error('full'); } };
  const { store, storage } = settings(db);
  store.setItem('ngpt_key', 'recent');
  assert.ok(store.isTemporary('ngpt_key'));
  storage({ storageArea: {}, key: 'ngpt_key' });
  storage({ storageArea: db, key: 'model' });
  assert.equal(store.getItem('ngpt_key'), 'recent');
  storage({ storageArea: db, key: 'ngpt_key' });
  assert.equal(store.getItem('ngpt_key'), 'saved');
  store.setItem('model', 'recent');
  storage({ storageArea: db, key: null });
  assert.ok(!store.isTemporary('model'));
});

test('warn if a saved key still exists after signing out of a temporary account', () => {
  const { store, notice } = settings({ getItem: () => 'old' });
  store.setItem('ngpt_key', 'new');
  store.removeItem('ngpt_key');
  assert.match(notice.textContent, /could not be cleared/);
  assert.equal(store.getItem('ngpt_key'), null);
  assert.doesNotMatch(notice.textContent, /old|new/);
});

function memory() {
  const values = new Map();
  return {
    getItem: name => values.get(name) ?? null,
    setItem: (name, value) => values.set(name, value),
    removeItem: name => values.delete(name),
  };
}

test('changing accounts and signing out while away invalidates the redirect', () => {
  const local = memory(), tab = memory();
  settings(local, tab).store.rememberSignIn('ngpt_key');
  const peer = settings(local, memory()).store;
  peer.setItem('ngpt_key', 'replacement');
  peer.removeItem('ngpt_key');
  const callback = settings(local, tab).store.signInGuard('ngpt_key');
  assert.throws(callback.check, /Sign-in canceled/);
  callback.finish();
  assert.equal(local.getItem('ngpt_key'), null);
});

test('a stale callback cannot clear a newer sign-in', () => {
  const local = memory(), tab = memory();
  const { store } = settings(local, tab);
  store.rememberSignIn('ngpt_key');
  const first = store.signInGuard('ngpt_key');
  first.check();
  store.rememberSignIn('ngpt_key');
  assert.throws(first.check, /Sign-in canceled/);
  first.finish();
  const second = settings(local, tab).store.signInGuard('ngpt_key');
  second.check();
  store.removeItem('ngpt_key');
  assert.throws(second.check, /Sign-in canceled/);
  second.finish();
});

test('sign-in can use a temporary key but needs session storage for the redirect', () => {
  const { store } = settings(null, memory());
  store.rememberSignIn('ngpt_key');
  const attempt = store.signInGuard('ngpt_key');
  attempt.check();
  store.setItem('ngpt_key', 'choice');
  store.removeItem('ngpt_key');
  assert.throws(attempt.check, /Sign-in canceled/);
  attempt.finish();
  assert.throws(() => settings(memory(), null).store.rememberSignIn('ngpt_key'), /session storage/);
});

test('switching to paste before saving invalidates a pending sign-in', () => {
  const field = { addEventListener(name, listener) { this[name] = listener; } };
  const note = { textContent: 'Opening NanoGPT…' };
  const { store } = settings(memory(), memory(), { pastebtn: field, keyinput: field, authnote: note });
  const first = store.signInGuard('ngpt_key');
  field.click();
  assert.equal(note.textContent, '');
  assert.throws(first.check, /Sign-in canceled/);
  const second = store.signInGuard('ngpt_key');
  field.input();
  assert.throws(second.check, /Sign-in canceled/);
});

test('a different demo with a separate key cannot cancel this sign-in', () => {
  const local = memory();
  const { store, storage } = settings(local, memory());
  store.rememberSignIn('ngpt_key');
  const attempt = store.signInGuard('ngpt_key');
  storage({ storageArea: local, key: 'pl_key' });
  attempt.check();
  store.setItem('ngpt_key', 'manual');
  assert.throws(attempt.check, /Kept the key/);
  attempt.finish();
});
