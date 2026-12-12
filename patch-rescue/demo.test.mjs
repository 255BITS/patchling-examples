import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { smartapply } from 'patchling';
import { comparePatch, describeCost, expectedDifference } from './demo.mjs';

const samples = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url)));
const sampleById = id => samples.find(sample => sample.id === id);
const stale = sampleById('edge-empty-and-css-tricky-context-mismatch');

for (const sample of samples) {
  test(sample.id + ' is rejected by Git on the supplied original', t => {
    const dir = mkdtempSync(join(tmpdir(), 'patchling-rescue-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    execFileSync('git', ['init', '--quiet'], { cwd: dir });
    const file = join(dir, sample.path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, sample.original);
    const check = spawnSync('git', ['apply', '--check', '-'], { cwd: dir, input: sample.patch, encoding: 'utf8' });
    assert.ifError(check.error);
    assert.ok([1, 128].includes(check.status), check.stderr);
    assert.match(check.stderr, /error:/);
    assert.doesNotMatch(check.stderr, /No such file or directory/);
    if (sample.id.startsWith('llm-patch-')) {
      // The archived Qwen patches have bare paths. Check those paths too.
      const bare = spawnSync('git', ['apply', '-p0', '--check', '-'], { cwd: dir, input: sample.patch, encoding: 'utf8' });
      assert.match(bare.stderr, /corrupt patch|patch does not apply/);
      assert.ok(bare.status === 1 || bare.status === 128);
    }
  });
}

test('smartapply adapts renamed arguments locally after applyDiff cannot apply', async () => {
  const sample = sampleById('hard_renamed_fn');
  const result = await comparePatch(sample.original, sample.patch);
  assert.equal(result.applied.status, 'Could not apply');
  assert.equal(result.smart.output, sample.expected);
  assert.equal(describeCost(result.meter), '$0 · 0 model calls');
});

test('both engines apply the miscounted hunk locally, byte for byte', async () => {
  const sample = sampleById('single-line-mod-retry-count');
  const result = await comparePatch(sample.original, sample.patch);
  assert.equal(result.applied.output, sample.expected);
  assert.equal(result.smart.output, sample.expected);
  assert.equal(result.meter.calls, 0);
});

test('fallback needs an explicit request and key, including when a request function is available', async () => {
  const result = await comparePatch(stale.original, stale.patch, { fetchImpl: assert.fail });
  assert.equal(result.applied.status, 'Could not apply');
  assert.equal(result.smart.needsModel, true);
  assert.equal(result.meter.calls, 0);
});

test('a provider response goes through smartapply and retains model-reported usage', async () => {
  let requests = 0;
  const result = await comparePatch(stale.original, stale.patch, {
    apiKey: 'test-only', fetchImpl: async (url, options) => {
      requests++;
      assert.equal(url, 'https://nano-gpt.com/api/v1/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer test-only');
      const params = JSON.parse(options.body);
      assert.equal(params.include_usage, true);
      assert.ok(params.messages.some(m => m.content.includes(stale.original)));
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: stale.expected } }],
        usage: { prompt_tokens: 101, completion_tokens: 21, cost: 0.000032 },
      });
    },
  });
  assert.equal(requests, 1);
  assert.equal(result.smart.output, stale.expected);
  assert.equal(describeCost(result.meter), '$0.000032 · 1 model call · 101 tokens in · 21 tokens out');
});

test('a provider failure does not present a successful apply or a zero charge', async () => {
  const result = await comparePatch(stale.original, stale.patch, {
    apiKey: 'test-only', fetchImpl: async () => { throw new Error('Provider unavailable'); },
  });
  assert.equal(result.smart.status, 'Failed');
  assert.equal(result.smart.error, 'Provider unavailable');
  assert.equal(describeCost(result.meter), 'Cost unavailable · 1 model call');
});

test('missing, zero and non-USD prices stay distinct', () => {
  for (const costUsd of [undefined, null, '', ' ', false, -1]) {
    assert.match(describeCost({ calls: 1, pricing: { costUsd } }), /^Cost unavailable/);
  }
  assert.match(describeCost({ calls: 1, pricing: { costUsd: '0' } }), /^\$0 · 1/);
  assert.match(describeCost({ calls: 1, pricing: { cost: 0.10, paymentSource: 'XNO' } }), /^0.1 XNO/);
});

test('invalid and multi-file input cannot be reported as a successful comparison', async () => {
  for (const patch of ['no headers', stale.patch + stale.patch.replaceAll(stale.path, 'other.css'),
    '*** Begin Patch\n*** Update File: one\n@@\n-a\n+b\n*** Update File: two\n@@\n-c\n+d\n*** End Patch']) {
    await assert.rejects(comparePatch(stale.original, patch), /single-file/);
  }
});

test('no-op and deletion have distinct outcomes', async () => {
  const noop = await comparePatch('hello\n', '--- a/x\n+++ b/x\n@@ -1 +1 @@\n-hello\n+hello\n');
  assert.equal(noop.applied.status, 'Unchanged');
  assert.equal(noop.smart.status, 'Unchanged');
  const deleted = await comparePatch('hello\n', '--- a/x\n+++ /dev/null\n@@ -1 +0,0 @@\n-hello\n');
  assert.equal(deleted.applied.status, 'Deleted file');
  assert.equal(deleted.smart.status, 'Deleted file');
});

test('G04 preserves the explicit pointer rename locally and leaves context lines alone', async () => {
  const sample = sampleById('llm-patch-225d7d56-qwen2-5-coder-7b');
  const result = await comparePatch(sample.original, sample.patch, { apiKey: 'fixture', fetchImpl: assert.fail });
  assert.equal(result.applied.status, 'Could not apply');
  assert.equal(result.smart.status, 'Applied');
  assert.equal(result.smart.output, sample.expected);
  assert.equal(result.meter.calls, 0);
  assert.equal(expectedDifference(result.smart.output, sample.expected), '');
});

test('the comparison reports the first differing line for a wrong identifier', () => {
  const sample = sampleById('llm-patch-225d7d56-qwen2-5-coder-7b');
  const wrong = sample.expected.replace('**input_ptr = &expression;', '**input = &expression;');
  assert.equal(expectedDifference(wrong, sample.expected),
    'Line 72 expected "    const char **input_ptr = &expression;" and got "    const char **input = &expression;".');
});

test('token pointer and stale config now recover locally without using a supplied key', async () => {
  for (const id of ['llm-patch-2bab967b-qwen2-5-coder-7b', 'sloppy_wrong_context']) {
    const sample = sampleById(id);
    const result = await comparePatch(sample.original, sample.patch, { apiKey: 'fixture', fetchImpl: assert.fail });
    assert.equal(result.applied.status, 'Could not apply');
    assert.equal(result.smart.output, sample.expected);
    assert.equal(result.meter.calls, 0);
  }
});

test('a repair cannot silently change the padding or incur a second charge', async () => {
  for (const [patch, content, error] of [
    [stale.patch, stale.expected.replace('12px', '16px'), /refusing/],
    [stale.patch + stale.patch.replace('2px solid', '3px solid'), stale.expected, /one edit/],
  ]) {
    let calls = 0;
    const result = await comparePatch(stale.original, patch, {
      apiKey: 'fixture', fetchImpl: async () => {
        calls++;
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
      },
    });
    assert.equal(calls, 1);
    assert.equal(result.smart.status, 'Failed');
    assert.match(result.smart.error, error);
    assert.equal(result.meter.calls, 1);
  }
});

for (const id of ['llm-patch-459ad31c-qwen2-5-coder-7b', 'llm-patch-af5c7f29-qwen2-5-coder-7b']) {
  test(id + ' recovers the complete expected file with zero model calls', async () => {
    const sample = sampleById(id);
    const result = await comparePatch(sample.original, sample.patch);
    assert.equal(result.applied.output, sample.expected);
    assert.equal(result.smart.output, sample.expected);
    assert.equal(result.meter.calls, 0);
  });
}

test('the homepage sample uses the pinned engine locally and adds a working reset and win message', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const source = html.match(/<textarea id="content"[^>]*>([^]*?)<\/textarea>/)[1]
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  const diff = html.match(/const SAMPLE_DIFF = `([^`]+)`;/)[1];
  const result = await smartapply(diff, { 'index.html': source }, { callLlmForApply: assert.fail });
  assert.match(result['index.html'], /<button onclick="jump\(0\)">Reset/);
  const script = result['index.html'].match(/<script>([^]*?)<\/script>/)[1];
  const nodes = { '#score': {}, '#hint': {} };
  const jump = runInNewContext(script + '\njump', { document: { querySelector: id => nodes[id] } });
  for (const step of [3, 3, 3, 3, 5]) jump(step);
  assert.equal(nodes['#score'].value, '17');
  assert.equal(nodes['#hint'].textContent, 'You did it!');
  jump(0);
  assert.equal(nodes['#score'].value, '0');
  assert.equal(nodes['#hint'].textContent, '');
});
