import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openBrowser, withoutSecrets } from './browser.mjs';
import { game, pageOf } from './make-game.mjs';
import { codeOf, model } from './make-model.mjs';
import { applyPatch, make, recordedAuthor } from './patch-loop.mjs';
import { gamePage, RULES } from './playtest.mjs';

const read = name => readFileSync(new URL('./sample/' + name, import.meta.url), 'utf8');
const offline = { model: 'none', apiKey: 'none', callLlmForApply: async () => { throw new Error('no model'); } };
const applyRepair = (diff, text, options) => applyPatch(diff, 'index.html', text, options);
const makeGame = job => make({ kind: game, ...job });
const diffOf = (from, to) => `--- a/index.html\n+++ b/index.html\n@@ -1 +1 @@\n-${from}\n+${to}\n`;

/** A browser that reads the outcome from the page: <canvas data-plays="ok,ok,no" data-scene="won">. */
const pretend = async (html, method, args = []) => {
  const [, plays, scene] = /data-plays="([^"]*)" data-scene="([^"]*)"/.exec(html) ?? [null, '', ''];
  const list = plays.split(',').filter(Boolean);
  const picture = 'data:image/jpeg;base64,AAAA';
  if (method === 'info') return { plays: list.map((_, i) => 'play ' + i), errors: [] };
  if (method === 'basics') return { title: picture, start: picture, colors: 99, idle: 1, moved: 4, errors: [] };
  if (method === 'view') return { ok: true, colors: 99, picture, errors: [] };
  if (method === 'play') return { name: 'play ' + args[0], ok: list[args[0]] === 'ok', why: 'it broke', log: args[0] ? null : ['Enter'], after: { scene }, errors: [] };
  if (method === 'replay') return { state: { scene }, errors: [] };
  return picture;
};
const page = (plays, scene) => `<canvas data-plays="${plays}" data-scene="${scene}"></canvas>`;
const BROKEN = page('ok,ok,no', 'play'), WORSE = page('no,no,no', 'play'), DONE = page('ok,ok,ok', 'won');
const author = (first, ...diffs) => ({ goals: [], merge: offline, write: async () => first, async repair(goal) { this.goals.push(goal); return diffs.shift() ?? ''; } });

test('the recorded patch fits the recorded game without a model', async () => {
  const before = read('before.html'), { text: after, missed } = await applyRepair(read('repair.diff'), before, offline);
  assert.deepEqual(missed, []);
  assert.ok(before.includes('if(p.y<px(32)-5)') && !before.includes('function guidance()'));
  assert.ok(after.includes('if(p.y<px(33)-5)') && after.includes('function guidance()'));
});

test('the recorded crown fits the knight without a model', async () => {
  const sample = model.sample(), { text, missed } = await applyPatch(sample.diffs[0], model.file, sample.first, offline);
  assert.deepEqual(missed, []);
  assert.ok(!sample.first.includes('"crown"') && text.includes('{ name: "crown"'));
});

test('a patch may only change the game', async () => {
  await assert.rejects(applyRepair(diffOf('a', 'b').replaceAll('index.html', '../.bashrc'), 'a\n', offline), /Only index\.html exists/);
  await assert.rejects(applyRepair('I fixed it.', 'a\n', offline), /held no diff/);
});

test('one stale part does not waste the others', async () => {
  const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`), before = lines.join('\n') + '\n';
  const hunk = (at, old, now) => `@@ -${at},3 +${at},3 @@\n line ${at - 1}\n-${old}\n+${now}\n line ${at + 1}\n`;
  const head = '--- a/index.html\n+++ b/index.html\n';
  const { text: html, missed } = await applyRepair(head + hunk(5, 'line 5', 'FIVE') + hunk(20, 'something else', 'TWENTY') + hunk(30, 'line 30', 'THIRTY'), before, offline);
  assert.ok(html.includes('FIVE') && html.includes('THIRTY') && !html.includes('TWENTY'));
  assert.equal(missed.length, 1);
  assert.ok(missed[0].includes('TWENTY'));
  await assert.rejects(applyRepair(head + hunk(20, 'something else', 'TWENTY'), before, offline), /No part of the diff fits/);
});

test('the page is found in a reply', () => {
  assert.equal(pageOf('Here:\n```js\nlet a\n```\n```html\n<canvas></canvas>\n```'), '<canvas></canvas>');
  assert.equal(pageOf('<canvas></canvas>'), '<canvas></canvas>');
  assert.equal(pageOf('Sorry, no.'), null);
});

test('a saved game cannot reach the network', () => {
  const made = gamePage('<!doctype html><title>x</title>');
  assert.match(made, /^<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.ok(!made.includes('__kit'));
});

test('the browser does not get the API key', () => {
  assert.deepEqual(withoutSecrets({ PATH: '/bin', NANOGPT_API_KEY: 'x', PATCHLING_LLM_API_KEY: 'x', GITHUB_TOKEN: 'x' }), { PATH: '/bin' });
});

test('it stops when every check holds', async () => {
  const model = author(BROKEN, diffOf(BROKEN, DONE));
  const made = await makeGame({ brief: 'x', author: model, play: pretend });
  assert.equal(made.text.trim(), DONE);
  assert.ok(made.result.done);
  assert.equal(model.goals.length, 1);
  assert.match(model.goals[0], /FAIL {2}play "play 2": it broke/);
});

test('a worse version is undone and the model hears why', async () => {
  const steps = [], model = author(BROKEN, diffOf(BROKEN, WORSE), 'no diff here', diffOf(BROKEN, DONE));
  const made = await makeGame({ brief: 'x', author: model, play: pretend, save: (round, step) => steps.push(step.kept) });
  assert.equal(made.text.trim(), DONE);
  assert.deepEqual(steps, [true, false, false, true]);
  assert.match(model.goals[1], /made the game worse and was undone/);
  assert.match(model.goals[2], /was not applied: The reply held no diff/);
});

test('a failed request keeps the game so far', async () => {
  const model = { ...author(BROKEN), repair: async () => { throw Object.assign(new Error('402 no balance'), { fatal: true }); } };
  const made = await makeGame({ brief: 'x', author: model, play: pretend });
  assert.equal(made.text, BROKEN);
  await assert.rejects(makeGame({ brief: 'x', start: DONE, change: 'Add ice', author: model, play: pretend }), /no balance/);
});

test('a finished game still gets its requested change', async () => {
  const wanted = page('ok,ok,ok,ok', 'won'), model = author('', diffOf(DONE, wanted));
  const made = await makeGame({ brief: 'x', start: DONE, change: 'Add ice', author: model, play: pretend });
  assert.equal(made.text.trim(), wanted);
  assert.match(model.goals[0], /REQUESTED CHANGE\nAdd ice/);
  await assert.rejects(makeGame({ brief: 'x', start: DONE, change: 'Add ice', author: author(''), play: pretend, rounds: 1 }), /could not be made/);
});

test('the request shows the report and the contract', () => {
  const goal = game.goal({ brief: 'A frog', result: { plays: [], report: 'error: boom' }, change: '', trouble: '' });
  assert.ok(goal.includes('A frog') && goal.includes('error: boom') && goal.includes('HOW THE PAGE MUST WORK'));
});

test('a good model gets one look at its work, and a requested change does not', async () => {
  const kind = { ...model, goal: () => 'look', test: async () => ({ score: 7, done: true, usable: true, failures: [], sheet: null }) };
  const first = author('sculpture = 1\n', '--- a/sculpture.js\n+++ b/sculpture.js\n@@ -1 +1 @@\n-sculpture = 1\n+sculpture = 2\n');
  assert.equal((await make({ kind, brief: 'x', author: first, play: pretend })).text, 'sculpture = 2\n');
  assert.equal(first.goals.length, 1);
  const second = author('', '--- a/sculpture.js\n+++ b/sculpture.js\n@@ -1 +1 @@\n-sculpture = 2\n+sculpture = 3\n');
  assert.equal((await make({ kind, brief: 'x', start: 'sculpture = 2\n', change: 'crown', author: second, play: pretend })).text, 'sculpture = 3\n');
  assert.equal(second.goals.length, 1);
});

test('the code of a model is found in a reply', () => {
  assert.equal(codeOf('```js\nlet a\n```\n```js\nwindow.sculpture = {}\n```'), 'window.sculpture = {}');
  assert.equal(codeOf('No.'), null);
});

test('the hosted runs cannot read the site or reach the network', () => {
  for (const name of ['moonpond', 'knight']) {
    const page = readFileSync(new URL(`./demos/${name}/index.html`, import.meta.url), 'utf8');
    assert.match(page, /<iframe src="after\.html"[^>]* sandbox="allow-scripts"/);
    for (const version of ['before', 'after']) {
      assert.match(page, new RegExp(`data-page="${version}\\.html"`));
      assert.ok(readFileSync(new URL(`./demos/${name}/${version}.html`, import.meta.url), 'utf8').includes(RULES));
    }
  }
});

// Set CHROME_BIN to a Chromium program to run the recorded samples for real.
const real = { skip: !process.env.CHROME_BIN && 'CHROME_BIN is not set', timeout: 100_000, concurrency: true };
const withBrowser = async (options, use) => {
  const browser = await openBrowser(options);
  try { return await use(browser.play); } finally { await browser.close(); }
};

test('Chromium', real, async t => {
  await Promise.all([
    t.test('the recorded game starts with a fault', () => withBrowser({}, async play => {
      const { failures } = await game.test(play, read('before.html'));
      assert.equal(failures.length, 3);
      assert.match(failures[2], /play "win": Stopped at .*"x":294\.4,"y":1038/);
    })),
    t.test('the recorded patch fixes it', () => withBrowser({}, async play => {
      const { text } = await applyRepair(read('repair.diff'), read('before.html'), offline);
      const result = await game.test(play, text);
      assert.ok(result.done, result.failures.join('\n'));
    })),
    t.test('a page cannot load anything', () => withBrowser({}, async play => {
      const result = await game.test(play, `<canvas id="game" width="960" height="540"></canvas><img src="https://example.com/a.png">
        <script>window.game={state:()=>({scene:"play"}),show(){},plays:[]}</script>`);
      assert.ok(!result.done);
      assert.ok(result.failures.some(line => /failed to load https:\/\/example\.com/.test(line)), result.failures.join('\n'));
    })),
    t.test('the knight gets its crown as a GLB file with four clips, and a lost part is noticed', () => withBrowser({ three: true }, async play => {
      const sample = model.sample(), knight = sample.first;
      const made = await make({ kind: model, brief: sample.brief, start: knight, change: sample.change, author: recordedAuthor(sample), play });
      const whole = made.result;
      assert.ok(whole.done && made.text.includes('"crown"'), whole.failures.join('\n'));
      assert.match(whole.report, /clip idle[\s\S]*clip walk[\s\S]*clip attack, 0\.8 s, plays once[\s\S]*clip cheer/);
      assert.equal(Buffer.from(whole.glb.split(',')[1], 'base64').toString('latin1', 0, 4), 'glTF');
      const broken = await model.test(play, knight.replace('name: "plume"', 'name: "feather"'));
      assert.deepEqual(broken.failures, ['FAIL  clips move parts that exist, and names are used once: clips move parts that do not exist: plume']);
      const invalid = await model.test(play, 'window.sculpture = {');
      assert.ok(!invalid.usable && invalid.failures.some(line => /SyntaxError/.test(line)));
    })),
  ]);
});
