import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const pages = ['index', 'overlay', 'object3d', 'comic', 'marvis', 'count'];
const frame = (value) => `data: ${JSON.stringify(value)}\n\n`;
const delta = frame({ choices: [{ delta: { content: 'diff prefix' } }] });
function harness(page, chunks, error, stallCancel = false) {
  const html = readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8');
  const parser = html.match(/async function readCompletionStream\([^]*?\n\}/)[0];
  const client = html.match(/function streamingCallLlm\(phase\) \{[^]*?\n\}/)[0];
  const chat = page === 'marvis' ? html.match(/async function streamCompletion\([^]*?\n\}/)[0] : '';
  const state = { requests: 0, cancelled: 0, released: 0, signal: null };
  const prog = { inDone: 0, outDone: 0, cost: 0, liveIn: 0, liveOut: 0, liveCost: 0, unpriced: 0 };
  let at = 0;
  const fields = {};
  const context = {
    NANOGPT: 'https://example.test', TextDecoder, performance, abort: null, prog, getKey: () => 'test-key',
    $: id => (fields[id] ??= {}), priceOf: () => ({ prompt: 1, completion: 1 }),
    words: (text) => String(text).split(/\s+/).length,
    paintUsage() {}, appendText() {},
    fetch: async (_url, init) => {
      state.requests += 1; state.signal = init.signal;
      return { ok: true, body: { getReader: () => ({
        async read() {
          if (at < chunks.length) return { value: new TextEncoder().encode(chunks[at++]), done: false };
          if (error) throw error;
          return { done: true };
        },
        async cancel() { state.cancelled += 1; if (stallCancel) return new Promise(() => {}); },
        releaseLock() { state.released += 1; },
      }) } };
    },
  };
  const api = runInNewContext(`${parser}\n${client}\n${chat}\n({ streamingCallLlm${chat ? ', streamCompletion' : ''} })`, context);
  return { api, state, prog, context };
}
const options = { apiKey: 'test-key', model: 'test-model', messages: [{ role: 'user', content: 'edit' }] };

for (const page of pages) {
  test(page + ': a failed stream clears only an unfinished proposal', async () => {
    const tool = frame({ choices: [{ delta: { tool_calls: [{ index: 0 }] } }] });
    for (const events of [[], [delta, tool], [delta, frame({ choices: [{ finish_reason: 'length' }] })]]) {
      for (const phase of ['Generating diff', 'Applying diff']) {
        const h = harness(page, [...events, 'data: [DONE]\n\n']);
        const output = h.context.$('diff');
        output.textContent = 'already generated';
        await assert.rejects(h.api.streamingCallLlm(phase)(options), { name: 'IncompleteCompletionError' });
        assert.equal(output.textContent, phase === 'Applying diff' ? 'already generated' : '');
        assert.equal(h.state.requests, 1);
      }
    }
  });
  test(`${page}: truncated SSE rejects without retry or committing live cost estimates`, async () => {
    const h = harness(page, [delta]);
    await assert.rejects(h.api.streamingCallLlm('Generating diff')(options), { name: 'IncompleteCompletionError' });
    assert.equal(h.state.requests, 1);
    assert.equal(h.state.cancelled, 1); assert.equal(h.state.released, 1);
    assert.equal(h.prog.liveIn, 0); assert.equal(h.prog.liveOut, 0); assert.equal(h.prog.liveCost, 0);
    assert.equal(h.prog.inDone, 0); assert.equal(h.prog.outDone, 0);
  });
  for (const reason of ['length', 'error', 'tool_calls', 'cancelled']) test(`${page}: ${reason} fails even with DONE`, async () => {
    const h = harness(page, [delta, frame({ choices: [{ delta: {}, finish_reason: reason }] }) + 'data: [DONE]\n\n']);
    await assert.rejects(h.api.streamingCallLlm('Generating diff')(options), { name: 'IncompleteCompletionError' });
    assert.equal(h.state.requests, 1); assert.equal(h.state.released, 1);
  });
  test(`${page}: final stop without a trailing newline is complete and keeps pricing`, async () => {
    const h = harness(page, [delta, 'data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], x_nanogpt_pricing: { inputTokens: 7, outputTokens: 3, costUsd: 0.01 } })]);
    const result = await h.api.streamingCallLlm('Generating diff')(options);
    assert.equal(result.choices[0].message.content, 'diff prefix');
    assert.equal(h.prog.inDone, 7); assert.equal(h.prog.outDone, 3); assert.equal(h.prog.cost, 0.01);
    assert.equal(h.state.cancelled, 1); assert.equal(h.state.released, 1);
  });
}

test('MARVIS chat rejects incomplete output and forwards its cancellation signal', async () => {
  const h = harness('marvis', [delta]);
  const controller = new AbortController();
  await assert.rejects(h.api.streamCompletion({ key: 'test-key', model: 'fake', messages: [], signal: controller.signal }), { name: 'IncompleteCompletionError' });
  assert.equal(h.state.signal, controller.signal);
  assert.equal(h.state.requests, 1); assert.equal(h.state.released, 1);
});

test('MARVIS chat preserves ordinary completed replies and streams their content', async () => {
  const h = harness('marvis', [delta, 'data: [DONE]\n\n']);
  const tokens = [];
  const result = await h.api.streamCompletion({ key: 'test-key', model: 'fake', messages: [], onDelta: (text) => tokens.push(text) });
  assert.equal(result.content, 'diff prefix');
  assert.deepEqual(tokens, ['diff prefix']);
  assert.equal(h.state.cancelled, 1); assert.equal(h.state.released, 1);
});

for (const page of pages) {
  test(`${page}: stalled transport cleanup does not hold completion pending`, { timeout: 1000 }, async () => {
    const h = harness(page, [delta, 'data: [DONE]\n\n'], null, true);
    assert.equal((await h.api.streamingCallLlm('Generating diff')(options)).choices[0].message.content, 'diff prefix');
    assert.equal(h.state.cancelled, 1); assert.equal(h.state.released, 1);
  });
}

for (const page of pages) {
  test(`${page}: a malformed data event fails even when followed by DONE`, async () => {
    const h = harness(page, [delta, 'data: {"choices":\n\ndata: [DONE]\n\n']);
    await assert.rejects(h.api.streamingCallLlm('Generating diff')(options), { name: 'IncompleteCompletionError' });
    assert.equal(h.prog.outDone, 0);
    assert.equal(h.prog.liveIn, 0);
    assert.equal(h.state.released, 1);
  });
  test(`${page}: CR and split CRLF preserve the complete streamed response`, async () => {
    const h = harness(page, [': keepalive\r', '\n' + delta.replaceAll('\n', '\r'),
      'data: {"choices":[],"x_nanogpt_pricing":{"inputTokens":7}}\r', '\n\r', '\ndata: [DONE]\r\r']);
    const answer = await h.api.streamingCallLlm('Generating diff')(options);
    assert.equal(answer.choices[0].message.content, 'diff prefix');
    assert.equal(h.prog.inDone, 7);
  });
}

for (const page of pages) {
  test(`${page}: late content after a finished choice cannot become output`, async () => {
    const h = harness(page, [frame({ choices: [{ delta: { content: 'final' }, finish_reason: 'stop' }] }),
      delta + 'data: [DONE]\n\n']);
    await assert.rejects(h.api.streamingCallLlm('Generating diff')(options), { name: 'IncompleteCompletionError' });
    assert.equal(h.prog.outDone, 0);
  });
}

for (const page of pages) {
  test(`${page}: changing or clearing a key prevents queued calls with stale credentials`, async () => {
    const h = harness(page, []);
    const request = h.api.streamingCallLlm('Applying diff');
    for (const newKey of [null, 'different']) {
      h.context.getKey = () => newKey;
      await assert.rejects(request(options), /account changed/);
    }
    assert.equal(h.state.requests, 0);
  });

  test(`${page}: string token counts stay numeric and unknown costs are distinct from zero USD`, async () => {
    for (const pricing of [{ costUsd: '0' }, { paymentSource: 'USD', cost: '0.2' }, { paymentSource: 'XNO', cost: 1 }]) {
      const h = harness(page, [delta, frame({ x_nanogpt_pricing: { inputTokens: '5', outputTokens: '9', ...pricing } }), 'data: [DONE]\n\n']);
      h.context.priceOf = () => undefined;
      await h.api.streamingCallLlm('Generating diff')(options);
      assert.equal(h.prog.inDone, 5);
      assert.equal(h.prog.outDone, 9);
      assert.equal(h.prog.unpriced, 0);
      assert.equal(h.prog.cost, pricing.paymentSource === 'XNO' ? NaN : Number(pricing.costUsd ?? pricing.cost));
    }
  });
}
