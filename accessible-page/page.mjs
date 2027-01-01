import { applyRecorded, diffLines, readText } from '../recorded-diff.mjs';
import { load, prepare } from './check.mjs';

const $ = id => document.getElementById(id);
const names = ['First version', 'After diff 1', 'After diff 2'];
const read = path => readText(path, import.meta.url);

// Each version is { files, diff, problems, report, done }. The last three come from the check.
let versions = [], selected = 0, busy = false;

function select(index) {
  selected = index;
  const version = versions[index], frame = document.createElement('iframe');
  // The next version opens at the same height, so it is easy to see whether anything moves.
  const top = $('shop').firstChild?.contentWindow?.scrollY ?? 0;
  frame.title = `The lamp shop, ${names[index].toLowerCase()}`;
  load(frame, version.files).then(() => frame.contentWindow?.scrollTo({ top, behavior: 'instant' }));
  $('shop').replaceChildren(frame);
  $('report-title').textContent = `The check on the ${index ? 'page after diff ' + index : 'first version'}`;
  $('report').textContent = version.report ?? 'Not checked yet.';
  $('diff-title').textContent = index ? `Diff ${index}` : 'Diff';
  $('diff').replaceChildren(...diffLines(version.diff ?? 'No diff yet. This is the page as the shop made it.'));
  renderVersions();
}

function renderVersions() {
  for (const [index, button] of [...$('versions').children].entries()) {
    const version = versions[index], count = version?.problems?.length;
    button.disabled = !version;
    button.setAttribute('aria-pressed', index === selected);
    button.lastElementChild.textContent = !version ? 'not made yet' : !version.problems ? 'not checked yet' : version.done ? 'passes' : `${count} ${count === 1 ? 'problem' : 'problems'}`;
  }
}

$('versions').append(...names.map((name, index) => {
  const button = document.createElement('button');
  button.className = 'ver';
  button.disabled = true;
  button.append(name, ' ', document.createElement('small'));
  button.onclick = () => select(index);
  return button;
}));

const files = {};
for (const name of ['index.html', 'style.css', 'photos.txt']) files[name] = await read('sample/' + name);
const diffs = [await read('round-1.diff'), await read('round-2.diff')];
versions = [{ files }];
select(0);

// The button keeps the focus while it works, so it is not disabled.
$('run').onclick = async () => {
  if (busy) return;
  busy = true;
  $('run').setAttribute('aria-disabled', 'true');
  const say = text => { $('status').textContent = text; };
  try {
    versions = [{ files }];
    select(0);
    say('Loading axe-core…');
    const check = await prepare(files);
    say('Checking the first version…');
    Object.assign(versions[0], await check(files));
    select(0);
    for (const [index, diff] of diffs.entries()) {
      say(`Applying diff ${index + 1}…`);
      const next = await applyRecorded(diff, versions[index].files, `Diff ${index + 1} does not fit`);
      say(`Checking the page after diff ${index + 1}…`);
      versions.push({ files: next, diff, ...await check(next) });
      select(index + 1);
    }
    const { done, problems } = versions.at(-1);
    say(done ? 'The page passes this check after two diffs. Switch between the versions and see whether anything moves.'
      : `The page still has problems after two diffs: ${problems.length}. Read the check's message below.`);
  } catch (error) {
    say(error.message);
  } finally {
    busy = false;
    $('run').removeAttribute('aria-disabled');
    $('run').textContent = 'Run it again';
  }
};
$('status').textContent = 'Ready.';
$('run').disabled = false;
