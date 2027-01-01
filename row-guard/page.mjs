import { applyRecorded, diffLines, readText } from '../recorded-diff.mjs';
import { parseReply, paths, promiseOf, summary } from './check.mjs';

const $ = id => document.getElementById(id);
const read = path => readText(path, import.meta.url);
const people = ['visitor', 'Ben', 'Cai', 'Ana', 'Dee'];
const names = { visitor: 'Signed-out visitor', Ben: 'Ben', Cai: 'Cai', Ana: 'Ana', Dee: 'Dee' };
// Each version with a note on the left text and one on the message of the check.
const steps = [
  ['Start', 'This is who-can-do-what.md, one of the project files.', 'The first request held a shorter message, from a check that tried less.'],
  ['After diff 1', 'It passed the first check. After that, the check tried more, such as emptying whole tables.', 'The second request held a shorter message, without the triggers, the counters and the row numbers.'],
  ['After diff 2', 'It passed the second check. After that, the check also tried triggers and counters.', 'The third request held a shorter message, without the row numbers.'],
  ['After diff 3', 'It passed the third check. After that, the check also tried to use the number of the next row, which makes the next person’s new row fail.', 'The fourth request held this message.'],
  ['After diff 4', 'The answer to the message after diff 3. From now on, the app has to leave out the id when it adds or changes a row.', 'The loop ends when nothing is wrong. A pass covers only what the check tries, so a person should still read the policies.'],
];

function make(tag, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

const [texts, replies] = await Promise.all([
  Promise.all(paths.map(path => read('start/' + path))),
  Promise.all(steps.slice(1).map((_, i) => read(`replies/${i + 1}.md`))),
]);
const diffs = replies.map(parseReply);
const startFiles = Object.fromEntries(paths.map((path, i) => [path, texts[i]]));
const promises = Object.fromEntries([...startFiles[paths[0]].matchAll(/^- \*\*(.+?)\.\*\* (.+)$/gm)].map(([, name, text]) => [name, text]));

let versions = [{ files: startFiles }]; // Each checked version is { files, done, report }.
let shown = 0, busy = false;
let rows = [], cells = new Map(), opened = null;

// The grid
const cellKey = (where, who) => `${where} ${who}`;

function addRow(where) {
  const row = $('grid').tBodies[0].insertRow(), head = make('th');
  head.scope = 'row';
  where.split('_').forEach((part, i, all) => head.append(part + (all[i + 1] ? '_' : ''), document.createElement('wbr')));
  row.append(head);
  rows.push(where);
  for (const who of people) cells.set(cellKey(where, who), { where, who, box: row.insertCell(), list: [] });
}

function clearGrid() {
  rows = [];
  cells = new Map();
  $('grid').tBodies[0].replaceChildren();
  Object.keys(promiseOf).forEach(addRow);
}

const kindOf = attempt => attempt.ok ? 'ok' : attempt.leak ? 'leak' : 'broken';
function addAttempt(attempt) {
  const key = cellKey(attempt.row, attempt.who);
  if (!cells.has(key)) addRow(attempt.row); // A diff can add a table.
  const cell = cells.get(key);
  cell.list.push(attempt);
  const leaks = new Set(), broken = new Set();
  for (const { ok, leak, what } of cell.list) if (!ok) (leak ? leaks : broken).add(what);
  const button = make('button');
  button.tabIndex = -1;
  button.dataset.cell = key;
  button.setAttribute('aria-expanded', 'false');
  // The spoken name is this hidden text and the words you see after it.
  const good = cell.list.filter(one => one.ok).length;
  button.append(make('span', `${names[cell.who]}, ${cell.where}: ${good} of ${cell.list.length} as promised. `, 'spoken'));
  const dots = make('span', '', 'dots');
  for (const one of cell.list) dots.append(make('i', '', `dot ${kindOf(one)}`));
  button.append(dots);
  if (leaks.size) button.append(make('span', `can ${[...leaks].join(', ')}`, 'words leak'));
  if (broken.size) button.append(make('span', `cannot ${[...broken].join(', ')}`, 'words broken'));
  cell.box.className = leaks.size ? 'leak' : broken.size ? 'broken' : 'ok';
  cell.box.replaceChildren(button);
}

function closeCell() {
  $('detail')?.remove();
  $('grid').querySelector('[aria-expanded=true]')?.setAttribute('aria-expanded', 'false');
}

function openCell(key) {
  closeCell();
  const { where, who, box, list } = cells.get(key);
  const button = box.firstChild, row = make('tr'), detail = make('td');
  button.setAttribute('aria-expanded', 'true');
  row.id = 'detail';
  detail.colSpan = people.length + 1;
  const promise = who === 'visitor' ? 'Signed out' : promiseOf[where] ?? where;
  const words = promises[promise] ? `Promise: ${promise}. ${promises[promise]}` : `who-can-do-what.md has no promise called “${promise}”.`;
  detail.append(make('h3', `${names[who]} on ${where}`), make('p', words, 'hint'));
  for (const [title, leak] of [['Should fail', true], ['Should work', false]]) {
    const some = list.filter(one => one.leak === leak);
    if (!some.length) continue;
    const items = make('ul');
    for (const one of some) {
      const item = make('li', '', kindOf(one));
      const what = one.where === where ? one.what : `${one.what} ${one.where}`;
      item.append(make('b', `${one.ok ? '✓' : '✕'} ${what}`), make('span', one.got), make('code', one.text));
      items.append(item);
    }
    detail.append(make('h4', title), items);
  }
  row.append(detail);
  box.parentNode.after(row);
}

$('grid').addEventListener('click', event => {
  const key = event.target.closest('button')?.dataset.cell;
  if (!key) return;
  focusable(key);
  opened = opened === key ? null : key;
  if (opened) openCell(key); else closeCell();
  // Show the details, and keep the cell in view even when they are long.
  $('detail')?.scrollIntoView({ block: 'nearest' });
  cells.get(key).box.firstChild.scrollIntoView({ block: 'nearest' });
});

// One cell is in the tab order. The arrow keys move to the others.
function focusable(key) {
  for (const { box } of cells.values()) if (box.firstChild) box.firstChild.tabIndex = -1;
  const button = cells.get(key).box.firstChild;
  button.tabIndex = 0;
  return button;
}
$('grid').addEventListener('keydown', event => {
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
  const cell = cells.get(event.target.dataset.cell);
  if (!step || !cell) return;
  event.preventDefault();
  let row = rows.indexOf(cell.where), column = people.indexOf(cell.who), next;
  do next = cells.get(cellKey(rows[row += step[0]], people[column += step[1]]));
  while (next && !next.list.length);
  if (next) focusable(cellKey(next.where, next.who)).focus();
});

// Everything around the grid
function showSteps() {
  $('steps').replaceChildren(...steps.map(([title], i) => {
    const item = make('li'), button = make('button'), version = versions[i];
    button.append(make('b', title), make('span', version?.done ? summary(version.done) : 'Not checked yet.'));
    button.disabled = busy || !version?.done;
    if (version?.done) button.classList.add(version.done.every(one => one.ok) ? 'ok' : 'leak');
    if (i === shown) button.setAttribute('aria-current', 'step');
    button.onclick = () => {
      show(i);
      $('status').textContent = summary(version.done);
      $('steps').children[i].firstChild.focus();
    };
    item.append(button);
    return item;
  }));
}

function showFile() {
  $('source').textContent = versions[shown].files[$('file').value];
  $('source').scrollTop = 0;
}

/** Shows a version: its diff, its grid once it is checked, and the message of the check. */
function show(step) {
  shown = step;
  const { done, report } = versions[step], recorded = diffs[step - 1];
  $('left-name').textContent = recorded ? `Diff ${step}` : 'What the app promises';
  $('reply').hidden = !recorded;
  $('reply').replaceChildren(...(recorded?.words ?? '').split('`').map((part, i) => i % 2 ? make('code', part) : part));
  [, $('left-note').textContent, $('report-note').textContent] = steps[step];
  $('left').replaceChildren(...recorded ? diffLines(recorded.diff) : [startFiles[paths[0]]]);
  $('left').scrollTop = 0;
  $('report').textContent = report ?? 'Not checked yet.';
  clearGrid();
  done?.forEach(addAttempt);
  if (done && !cells.get(opened)?.list.length) opened = null;
  if (done) focusable(opened ?? cellKey(rows[0], people[0]));
  if (done && opened) openCell(opened);
  showFile();
  showSteps();
}

function check(files) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('worker.mjs', import.meta.url), { type: 'module' });
    const end = (settle, value) => { worker.terminate(); settle(value); };
    let count = 0;
    worker.onerror = () => end(reject, new Error('Postgres could not load. Check your connection and try again.'));
    worker.onmessage = ({ data: { attempt, result, error } }) => {
      if (result) end(resolve, result);
      else if (error) end(reject, new Error(error));
      else {
        addAttempt(attempt);
        $('count').textContent = `${++count} attempts so far`;
      }
    };
    worker.postMessage(files);
  });
}

// The button always does the next step of the loop.
function showNext(message) {
  const next = versions.at(-1).done ? versions.length : 0;
  $('run').textContent = !next ? 'Check the database' : next < steps.length ? `Apply diff ${next}` : 'Start over';
  $('run').setAttribute('aria-disabled', String(busy));
  $('status').textContent = message;
  showSteps();
}

$('run').onclick = async () => {
  if (busy) return;
  if (versions.length === steps.length && versions.at(-1).done) {
    versions = [{ files: startFiles }];
    opened = null;
    show(0);
    showNext('Ready.');
    return;
  }
  const kept = versions;
  busy = true;
  try {
    if (versions.at(-1).done) {
      const files = await applyRecorded(diffs[versions.length - 1].diff, versions.at(-1).files, 'The diff does not fit');
      versions = [...versions, { files }];
    }
    show(versions.length - 1);
    showNext(shown ? `Diff ${shown} applied. Checking…` : 'Checking…');
    $('count').textContent = 'Starting Postgres…';
    Object.assign(versions.at(-1), await check(versions.at(-1).files));
    busy = false;
    $('count').textContent = '';
    show(shown);
    showNext(summary(versions.at(-1).done));
  } catch (error) {
    busy = false;
    versions = kept;
    $('count').textContent = '';
    show(versions.length - 1);
    showNext(error.message);
  }
};

$('file').append(...paths.map(path => new Option(path)));
$('file').onchange = showFile;
show(0);
showNext('Ready.');
