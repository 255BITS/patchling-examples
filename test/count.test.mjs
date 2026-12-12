import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../count.html', import.meta.url), 'utf8');

function counter() {
  const nodes = new Map();
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, {
      style: {}, textContent: '', addEventListener() {}, setAttribute(k, v) { this[k] = v; }, appendChild() {},
    });
    return nodes.get(id);
  };
  const state = {
    key: 'demo', calls: 0, applies: 0, paths: ['count'],
    generate: async () => 'diff', update: n => String(n + 1),
  };
  const context = {
    $, performance, AbortController, setInterval() {}, clearInterval() {},
    document: { createElement: () => ({}), querySelector: $, querySelectorAll: () => [$('picker')] },
    getKey: () => state.key, MODEL: 'proposal', APPLY: 'repair', abort: null, prog: {},
    renderAuth() { $('start').disabled = !state.key; },
    streamingCallLlm() {}, paintUsage() {}, closeModelPicker() {}, buildEnvironment: map => map,
    generateDiff: async (files, goal, opts) => {
      state.calls++;
      assert.match(goal, /unified diff/);
      return state.generate(files, opts);
    },
    parseDiffPerFile: () => state.paths.map(path => [path, 'diff']),
    smartapply: async (_, files) => {
      state.applies++;
      return {count: state.update(Number(files.count))};
    },
  };
  const code = [
    html.slice(html.indexOf('const START ='), html.indexOf('let MODEL =')),
    html.slice(html.indexOf('// ---------- the counting loop'), html.indexOf('// ---------- boot')),
    '({ run: runLoop, stop: stopLoop })',
  ].join('\n');
  return { $, state, ...runInNewContext(code, context) };
}

test('Count only publishes verified increments. A new run starts at one and finishes in 99 steps', async () => {
  const {run, state, $} = counter();
  for (const wrong of ['4', '3.0', '3 extra', undefined]) {
    state.update = n => n === 1 ? '2' : wrong;
    await run();
    assert.equal($('phase').textContent, 'failed');
    assert.equal($('num').textContent, 2);
    assert.match($('verdict').textContent, /expected 3/);
  }
  state.update = n => String(n + 1);
  const prior = state.calls;
  await run();
  assert.equal(state.calls - prior, 99);
  assert.equal($('bar')['aria-valuenow'], 100);
  assert.equal($('phase').textContent, 'passed');
  assert.equal($('stop').disabled, true);
  assert.equal($('picker').disabled, false);
});

test('Count rejects extra files before apply and distinguishes a provider error from a wrong result', async () => {
  const {run, state, $} = counter();
  state.paths.push('unexpected');
  await run();
  assert.equal(state.applies, 0);
  assert.match($('verdict').textContent, /another file/);
  state.generate = async () => { throw new Error('Incomplete stream'); };
  await run();
  assert.equal($('phase').textContent, 'error');
  assert.match($('verdict').textContent, /Incomplete stream/);
});

test('Count stops during generation without processing a late diff under a new account', async () => {
  for (const logout of [false, true]) {
    const {run, state, stop, $} = counter();
    let signal;
    const gate = Promise.withResolvers();
    state.generate = (_, opts) => { signal = opts.signal; return gate.promise; };
    const pending = run();
    await run();
    assert.equal(state.calls, 1);
    assert.equal($('picker').disabled, true);
    if (logout) state.key = null;
    else stop('user');
    gate.resolve('late diff');
    await pending;
    assert.equal(signal.aborted, true);
    assert.equal($('phase').textContent, 'stopped');
    assert.equal($('num').textContent, 1);
    assert.equal($('start').disabled, logout);
    assert.equal(state.applies, 0);
  }
});
