import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openBrowser, withoutSecrets } from './browser.mjs';
import { applyRepair, makeGame, pageOf, recordedAuthor, repairGoal } from './make-game.mjs';
import { failures, finished, gamePage, playtest } from './playtest.mjs';

const read = name => readFileSync(new URL('./sample/' + name, import.meta.url), 'utf8');
const offline = { model: 'none', apiKey: 'none', callLlmForApply: async () => { throw new Error('no model'); } };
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
const author = (first, ...diffs) => ({ goals: [], merge: offline, build: async () => first, async repair(goal) { this.goals.push(goal); return diffs.shift() ?? ''; } });

test('the recorded patch fits the recorded game without a model', async () => {
  const before = read('before.html'), { html: after, missed } = await applyRepair(read('repair.diff'), before, offline);
  assert.deepEqual(missed, []);
  assert.ok(before.includes('if(p.y<px(32)-5)') && !before.includes('function guidance()'));
  assert.ok(after.includes('if(p.y<px(33)-5)') && after.includes('function guidance()'));
});

test('a patch may only change the game', async () => {
  await assert.rejects(applyRepair(diffOf('a', 'b').replaceAll('index.html', '../.bashrc'), 'a\n', offline), /Only index\.html exists/);
  await assert.rejects(applyRepair('I fixed it.', 'a\n', offline), /held no diff/);
});

test('one stale part does not waste the others', async () => {
  const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`), before = lines.join('\n') + '\n';
  const hunk = (at, old, now) => `@@ -${at},3 +${at},3 @@\n line ${at - 1}\n-${old}\n+${now}\n line ${at + 1}\n`;
  const head = '--- a/index.html\n+++ b/index.html\n';
  const { html, missed } = await applyRepair(head + hunk(5, 'line 5', 'FIVE') + hunk(20, 'something else', 'TWENTY') + hunk(30, 'line 30', 'THIRTY'), before, offline);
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
  assert.equal(made.html.trim(), DONE);
  assert.ok(finished(made.result));
  assert.equal(model.goals.length, 1);
  assert.match(model.goals[0], /FAIL {2}play "play 2": it broke/);
});

test('a worse version is undone and the model hears why', async () => {
  const steps = [], model = author(BROKEN, diffOf(BROKEN, WORSE), 'no diff here', diffOf(BROKEN, DONE));
  const made = await makeGame({ brief: 'x', author: model, play: pretend, save: (round, step) => steps.push(step.kept) });
  assert.equal(made.html.trim(), DONE);
  assert.deepEqual(steps, [true, false, false, true]);
  assert.match(model.goals[1], /made the game worse and was undone/);
  assert.match(model.goals[2], /was not applied: The reply held no diff/);
});

test('a failed request keeps the game so far', async () => {
  const model = { ...author(BROKEN), repair: async () => { throw Object.assign(new Error('402 no balance'), { fatal: true }); } };
  const made = await makeGame({ brief: 'x', author: model, play: pretend });
  assert.equal(made.html, BROKEN);
  await assert.rejects(makeGame({ brief: 'x', start: DONE, change: 'Add ice', author: model, play: pretend }), /no balance/);
});

test('a finished game still gets its requested change', async () => {
  const wanted = page('ok,ok,ok,ok', 'won'), model = author('', diffOf(DONE, wanted));
  const made = await makeGame({ brief: 'x', start: DONE, change: 'Add ice', author: model, play: pretend });
  assert.equal(made.html.trim(), wanted);
  assert.match(model.goals[0], /REQUESTED CHANGE\nAdd ice/);
  await assert.rejects(makeGame({ brief: 'x', start: DONE, change: 'Add ice', author: author(''), play: pretend, rounds: 1 }), /could not be made/);
});

test('the request shows the report and the contract', () => {
  const goal = repairGoal({ brief: 'A frog', result: { checks: { runs: true }, plays: [], errors: ['boom'] }, change: '', trouble: '' });
  assert.ok(goal.includes('A frog') && goal.includes('error: boom') && goal.includes('HOW THE PAGE MUST WORK'));
});

// Set CHROME_BIN to a Chromium program to play the recorded games for real.
const real = { skip: !process.env.CHROME_BIN && 'CHROME_BIN is not set', timeout: 100_000 };
test('Chromium finds the recorded fault, and the patch fixes it', real, async () => {
  const browser = await openBrowser();
  try {
    const recorded = recordedAuthor(), results = [];
    const made = await makeGame({ brief: recorded.brief, author: recorded, play: browser.play, save: (_, step) => results.push(step.result) });
    assert.equal(results.length, 2);
    assert.equal(failures(results[0]).length, 3);
    assert.match(failures(results[0])[2], /play "win": Stopped at .*"x":294\.4,"y":1038/);
    assert.ok(finished(made.result), failures(made.result).join('\n'));
  } finally { await browser.close(); }
});

test('a game cannot load anything', real, async () => {
  const browser = await openBrowser();
  try {
    const result = await playtest(browser.play, `<canvas id="game" width="960" height="540"></canvas><img src="https://example.com/a.png">
      <script>window.game={state:()=>({scene:"play"}),show(){},plays:[]};fetch("https://example.com/").catch(()=>{throw new Error("blocked")})</script>`);
    assert.ok(!finished(result));
    assert.ok(result.errors.some(line => /failed to load https:\/\/example\.com/.test(line)), result.errors.join('\n'));
  } finally { await browser.close(); }
});
