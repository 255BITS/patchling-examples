import { comparePatch, describeCost, model } from './demo.mjs';

const $ = id => document.getElementById(id);
const response = await fetch(new URL('./cases.json', import.meta.url));
if (!response.ok) throw new Error('Could not load the examples');
const cases = await response.json();
for (const sample of cases) $('case').add(new Option(sample.title, sample.id));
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

let busy = false;
async function compare(apiKey) {
  if (busy) return;
  busy = true;
  const controls = ['case', 'original', 'patch', 'run', 'key'];
  for (const id of controls) $(id).disabled = true;
  const sample = cases.find(entry => entry.id === $('case').value);
  resetResult();
  try {
    const result = await comparePatch($('original').value, $('patch').value, {
      apiKey,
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
    renderOutput('smart', result.smart);
    $('meter').textContent = describeCost(result.meter);
    let detail = result.smart.error ?? '';
    if (sample && typeof result.smart.output === 'string') {
      detail = result.smart.output === sample.expected ? 'Matches the expected file.' : 'Differs from the expected file.';
    }
    $('detail').textContent = detail;
    $('detail').hidden = !detail;
    $('fallback').hidden = !(result.smart.needsModel || (apiKey && result.smart.error));
    $('message').textContent = 'Comparison complete.';
  } catch (error) {
    $('message').textContent = error.message;
  } finally {
    for (const id of controls) $(id).disabled = false;
    busy = false;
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
