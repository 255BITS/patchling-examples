import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { compare, contrast } from '../accessible-page/check.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const names = ['index.html', 'style.css'];
const diffs = [1, 2].map(n => read(`accessible-page/round-${n}.diff`));
const words = html => html.replace(/<(script|title)[^]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/);
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

test('both recorded diffs apply cleanly, change only the two files and keep every word', t => {
  const dir = mkdtempSync(join(tmpdir(), 'accessible-page-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of names) writeFileSync(join(dir, name), read('accessible-page/sample/' + name));
  const now = () => names.map(name => readFileSync(join(dir, name), 'utf8'));
  const [[html], ...after] = [now(), ...diffs.map(diff => {
    for (const [, name] of diff.matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm)) assert.ok(names.includes(name), name);
    execFileSync('git', ['apply', '--no-index', '-'], { cwd: dir, input: diff });
    return now();
  })];
  const [fixed, css] = after[1];
  assert.deepEqual(words(fixed), words(html));
  assert.doesNotMatch(html, /\balt=/);
  for (const [image] of fixed.matchAll(/<img[^>]*>/g)) assert.match(image, /\balt="/);
  assert.match(fixed, /<html lang="en">/);
  // The second round gives the form fields an edge that can be seen.
  const colour = (text, name) => rgb(text.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))[1]);
  assert.ok(contrast(colour(after[0][1], 'line'), colour(css, 'paper')) < 3);
  assert.ok(contrast(colour(css, 'field-line'), colour(css, 'paper')) >= 3);
});

test('the check notices words and areas that move, vanish, appear or change their colour or font', () => {
  const ink = [36, 52, 59, 1], paper = [251, 246, 236, 1], box = { x: 20, y: 40, width: 60, height: 20 };
  const look = ({ word = {}, area = {}, more = [] } = {}) => ({
    seen: [{ what: 'Lamps', colour: ink, drawn: { 'font weight': '400', filter: 'none', opacity: 1 }, ...box, ...word }, { what: 'Lamps', colour: ink, ...box, y: 400 }],
    areas: [{ what: 'background', of: '<div>', soft: false, colour: paper, ...box, ...area }, ...more],
  });
  const problems = now => compare(look(), now).problems.join('\n');
  assert.equal(problems(look()), '');
  assert.equal(problems(look({ word: { x: 24 } })), '');
  assert.match(problems(look({ word: { x: 25 } })), /1 words and pictures moved/);
  assert.match(problems(look({ word: { what: 'Lights' } })), /no longer visible: Lamps/);
  assert.match(problems(look({ word: { colour: [200, 52, 59, 1] } })), /"Lamps" by 164/);
  assert.match(problems(look({ word: { drawn: { 'font weight': '800', filter: 'grayscale(1)', opacity: 1 } } })),
    /in 2 places.*the font weight of "Lamps" was 400 and is 800, the filter of "Lamps" was none and is grayscale\(1\)/);
  assert.equal(problems(look({ area: { colour: [240, 240, 230, 1] } })), '');
  assert.match(problems(look({ area: { colour: [231, 246, 236, 1] } })), /background of <div> by 20/);
  assert.match(problems(look({ area: { width: 90 } })), /is gone.*is new/);
  assert.match(problems(look({ more: [{ what: 'top edge', of: '<p>', colour: ink, ...box }] })), /top edge of <p> is new/);
});

test('the page says where the sample comes from and holds no result', () => {
  const page = read('accessible-page.html');
  assert.match(page, /The lamp shop is invented\. Claude Opus wrote both diffs/);
  assert.match(page, /The first one said nothing about the edges of the form fields/);
  assert.match(page, /id="limits-title">What this page cannot check</);
  assert.match(page, /Anything else can change without being noticed/);
  assert.doesNotMatch(page, /the look stays the same/);
  assert.match(page, /<footer class="related">/);
  assert.match(page, /<pre id="report"[^>]*><\/pre>/);
  assert.match(page, /<pre id="diff"[^>]*><\/pre>/);
  assert.match(read('accessible-page/check.mjs'), /npm\/axe-core@\d+\.\d+\.\d+\/axe\.min\.js/);
});
