import { applyGoal, paths, readProject } from './project.mjs';

const el = id => document.getElementById(id);
const iframe = el('game');
const source = el('source');
let seed, current, previous, drafts, sampleDiff;
let selected = paths[0], mode = 'sample', request = null;

async function asset(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error('Could not load ' + path);
  return response.text();
}

function status(text, error = false) {
  el('status').textContent = text;
  el('status').dataset.error = String(error);
}

function sendLevel() {
  // A sandbox without allow-same-origin has an opaque origin.
  if (current) iframe.contentWindow.postMessage({ type: 'beacon-level', project: current.project }, '*');
}

function updateControls() {
  const busy = !!request;
  const dirty = current && paths.some(path => drafts[path] !== current.files[path]);
  const atSeed = current && paths.every(path => current.files[path] === seed[path]);
  el('sample-hint').textContent = dirty ? 'Apply or discard your file edits before running a goal.'
    : current && !atSeed
    ? 'The sample uses the starting files. Choose Custom goal to keep editing this version.'
    : 'Try a recorded two-file diff. No API key needed.';
  el('run').disabled = !current || busy || dirty || (mode === 'sample' ? !atSeed : !el('goal-input').value.trim() || !el('api-key').value.trim());
  el('run').textContent = busy ? 'Applying…' : (mode === 'sample' ? 'Apply sample' : 'Apply custom goal');
  el('stop').hidden = !busy || mode !== 'custom';
  el('undo').disabled = busy || dirty || !previous;
  source.readOnly = busy || !current;
  el('draft-actions').hidden = !dirty;
  el('sample-mode').disabled = el('custom-mode').disabled = busy;
  el('goal-input').disabled = el('api-key').disabled = busy;
  document.querySelector('[data-file="diff"]').disabled = !current?.diff;
}

function showFile(path) {
  selected = path;
  for (const button of document.querySelectorAll('[data-file]')) {
    button.setAttribute('aria-pressed', String(button.dataset.file === path));
  }
  source.hidden = path === 'diff';
  el('diff').hidden = path !== 'diff';
  if (path === 'diff') el('diff').textContent = current?.diff ?? '';
  else {
    source.setAttribute('aria-label', path);
    source.value = drafts?.[path] ?? '';
  }
}

function display(version) {
  current = version;
  drafts = { ...current.files };
  const { level, rules } = version.project;
  el('level-name').textContent = level.name;
  const platforms = level.platforms.length === 1 ? '1 platform' : `${level.platforms.length} platforms`;
  const enemies = rules.enemyCount === 1 ? '1 enemy' : `${rules.enemyCount} enemies`;
  el('counts').textContent = platforms + ' · ' + enemies;
  showFile(selected === 'diff' && !version.diff ? paths[0] : selected);
  sendLevel();
  updateControls();
}

function setMode(next) {
  mode = next;
  el('sample-panel').hidden = next !== 'sample';
  el('custom-panel').hidden = next !== 'custom';
  for (const name of ['sample', 'custom']) el(name + '-mode').setAttribute('aria-pressed', String(name === next));
  updateControls();
}
el('sample-mode').onclick = () => setMode('sample');
el('custom-mode').onclick = () => setMode('custom');
for (const id of ['api-key', 'goal-input']) el(id).oninput = updateControls;
for (const button of document.querySelectorAll('[data-file]')) button.onclick = () => showFile(button.dataset.file);
source.oninput = () => {
  drafts[selected] = source.value;
  updateControls();
  status(el('draft-actions').hidden ? 'No pending file edits.' : 'Draft only. Apply or discard your edits under Project files.');
};
el('discard').onclick = () => {
  drafts = { ...current.files };
  showFile(selected);
  updateControls();
  status('File edits discarded.');
};
el('save').onclick = () => {
  try {
    const project = readProject(drafts);
    previous = current;
    display({ files: { ...drafts }, project, diff: '' });
    status('File edits applied. The level has restarted.');
  } catch (error) { status(error.message, true); }
};
el('undo').onclick = () => {
  const version = previous;
  previous = null;
  display(version);
  status('Restored the previous level and rules.');
};
el('stop').onclick = () => request?.abort();
el('run').onclick = async () => {
  if (el('run').disabled) return;
  request = new AbortController();
  const { signal } = request;
  updateControls();
  status(mode === 'sample' ? 'Applying the recorded diff…' : 'Generating and applying a diff…');
  try {
    const engine = await import('https://esm.sh/patchling@0.3.6').catch(() => {
      throw new Error('Patchling could not load. You can still play and edit the files. Reconnect to esm.sh and reload to run goals.');
    });
    signal.throwIfAborted();
    const options = mode === 'sample'
      ? { sampleDiff }
      : { goal: el('goal-input').value.trim(), key: el('api-key').value.trim(), signal };
    const next = await applyGoal(engine, current.files, options);
    signal.throwIfAborted();
    previous = current;
    display(next);
    status('Applied. The level has restarted. Open Last diff to inspect the changes.');
  } catch (error) {
    if (signal.aborted) status('Stopped. Level unchanged. A request already sent may still be billed.');
    else status(error.message, true);
  } finally { request = null; updateControls(); }
};

try {
  const [level, rules, diff] = await Promise.all([...paths, 'sample.diff'].map(asset));
  seed = { 'level.json': level, 'rules.json': rules };
  sampleDiff = diff;
  iframe.addEventListener('load', sendLevel);
  iframe.src = new URL('preview.html', import.meta.url);
  display({ files: seed, project: readProject(seed), diff: '' });
  status('');
} catch (error) { status(error.message, true); }
