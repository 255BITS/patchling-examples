import { comparePatch, describeCost, expectedDifference, model } from './demo.mjs';

const $ = id => document.getElementById(id);
const response = await fetch(new URL('./cases.json', import.meta.url));
if (!response.ok) throw new Error('Could not load the examples');
const cases = await response.json();
const groups = new Map();
for (const sample of cases) {
  if (!groups.has(sample.corpus)) {
    const group = document.createElement('optgroup');
    group.label = sample.corpus;
    groups.set(sample.corpus, group);
    $('case').append(group);
  }
  groups.get(sample.corpus).append(new Option(sample.title, sample.id));
}
$('model').textContent = model;
$('case').disabled = false;

function resetResult() {
  $('path').textContent = '';
  $('message').textContent = '';
  $('results').hidden = true;
  $('fallback').hidden = true;
  $('key').value = '';
}

function renderOutput(prefix, result) {
  $(prefix + 'Status').textContent = result.status;
  const output = $(prefix + 'Output');
  output.hidden = typeof result.output !== 'string';
  output.textContent = result.output === '' ? '(empty file)' : (result.output ?? '');
}

let request = null;
$('stop').addEventListener('click', () => request?.abort());
async function compare(apiKey) {
  if (request) return;
  request = new AbortController();
  $('stop').hidden = !apiKey;
  const controls = ['case', 'original', 'patch', 'run', 'key'];
  for (const id of controls) $(id).disabled = true;
  const sample = cases.find(entry => entry.id === $('case').value);
  resetResult();
  try {
    const result = await comparePatch($('original').value, $('patch').value, {
      apiKey, signal: request.signal,
      onApply(applied, path) {
        $('path').textContent = path;
        renderOutput('direct', applied);
        renderOutput('smart', { status: apiKey ? 'Waiting for NanoGPT…' : 'Checking…' });
        $('detail').hidden = true;
        $('meter').textContent = '';
        $('results').hidden = false;
        $('message').textContent = apiKey ? 'Model request in progress.' : '';
      },
    });
    if (request.signal.aborted) {
      renderOutput('smart', { status: 'Stopped' });
      $('meter').textContent = result.meter.calls ? 'A request already sent may still be billed.' : describeCost(result.meter);
      $('fallback').hidden = false;
      $('message').textContent = 'Model request stopped. You can retry with a key.';
      return;
    }
    renderOutput('smart', result.smart);
    $('meter').textContent = describeCost(result.meter);
    let detail = result.smart.error ?? '';
    if (sample && typeof result.smart.output === 'string') {
      const difference = expectedDifference(result.smart.output, sample.expected);
      if (difference) $('smartStatus').textContent = 'Output differs from expected';
      detail = difference || 'Matches the expected file.';
    }
    $('detail').textContent = detail;
    $('detail').hidden = !detail;
    $('fallback').hidden = !(result.smart.needsModel || (apiKey && result.smart.error));
    $('message').textContent = 'Comparison complete.';
  } catch (error) {
    $('message').textContent = error.message;
  } finally {
    for (const id of controls) $(id).disabled = false;
    $('stop').hidden = true;
    request = null;
  }
}

function loadCase() {
  resetResult();
  const sample = cases.find(entry => entry.id === $('case').value);
  $('original').value = sample?.original ?? '';
  $('patch').value = sample?.patch ?? '';
  $('provenance').hidden = !sample;
  if (sample) {
    $('source').href = sample.source;
    $('source').textContent = sample.corpus + ' · ' + sample.id;
    $('note').textContent = sample.note;
    compare();
  } else {
    $('original').focus();
  }
}

$('case').addEventListener('change', loadCase);
for (const id of ['original', 'patch']) {
  $(id).addEventListener('input', () => {
    $('case').value = '';
    $('provenance').hidden = true;
    resetResult();
  });
}
$('run').addEventListener('click', () => compare());
$('fallback').addEventListener('submit', event => {
  event.preventDefault();
  const key = $('key').value.trim();
  if (key) compare(key);
  else $('message').textContent = 'Enter your NanoGPT API key to run the fallback.';
});
$('case').value = cases[0].id;
loadCase();
