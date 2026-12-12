import { applyDiff, applyPatchToFile, callLlmForApply, parseDiffPerFile, smartapply } from 'patchling';

export const model = 'xiaomi/mimo-v2.6-flash';

function outcome(files, path, original) {
  if (!Object.hasOwn(files, path)) return { status: 'Deleted file', output: null };
  return { status: files[path] === original ? 'Unchanged' : 'Applied', output: files[path] };
}

export function expectedDifference(output, expected) {
  if (output === expected) return '';
  const actualLines = output.split('\n');
  const expectedLines = expected.split('\n');
  let line = 0;
  while (actualLines[line] === expectedLines[line]) line++;
  const show = text => text === undefined ? 'end of file' : JSON.stringify(text);
  return 'Line ' + (line + 1) + ' expected ' + show(expectedLines[line]) + ' and got ' + show(actualLines[line]) + '.';
}

function measured(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function describeCost({ calls, pricing, usage }) {
  if (!calls) return '$0 · 0 model calls';
  const usd = measured(usage?.cost) ?? measured(pricing?.costUsd);
  const amount = measured(pricing?.cost);
  let cost = 'Cost unavailable';
  if (usd !== null) cost = '$' + usd;
  else if (amount !== null && pricing?.paymentSource === 'USD') cost = '$' + amount;
  else if (amount !== null && pricing?.paymentSource === 'XNO') cost = amount + ' XNO';
  const parts = [cost, '1 model call'];
  const input = measured(usage?.prompt_tokens ?? pricing?.inputTokens);
  const output = measured(usage?.completion_tokens ?? pricing?.outputTokens);
  if (input !== null) parts.push(input + ' tokens in');
  if (output !== null) parts.push(output + ' tokens out');
  return parts.join(' · ');
}

// Both engines start from the same original. A local run stops precisely where
// smartapply would ask for a model, including after its identifier-adaptation pass.
export async function comparePatch(original, patch, { apiKey, signal, fetchImpl = fetch, onApply = () => {} } = {}) {
  const parsed = parseDiffPerFile(patch);
  if (parsed.length !== 1) {
    throw new Error('Paste a single-file patch with a file header.');
  }
  const [[path, filePatch]] = parsed;

  const files = { [path]: original };
  const direct = applyDiff(files, patch);
  const applied = outcome(direct.files, path, original);
  if (!direct.changed && applyPatchToFile(original, filePatch) === null) {
    applied.status = 'Could not apply';
    applied.output = null;
  }
  onApply(applied, path);

  const needsModel = new Error('Model fallback needed');
  const meter = { calls: 0 };
  try {
    const result = await smartapply(patch, files, {
      model, apiKey, signal,
      callLlmForApply(file, content, diff, selectedModel, options) {
        if (!apiKey) throw needsModel;
        return callLlmForApply(file, content, diff, selectedModel, {
          ...options,
          async callLlm({ messages, temperature }) {
            // Repeated sections and distant hunks can each request a repair.
            // The form authorizes one request for this comparison.
            if (meter.calls) throw new Error('This patch needs another repair. Compare one edit at a time.');
            meter.calls++;
            const response = await fetchImpl('https://nano-gpt.com/api/v1/chat/completions', {
              signal,
              method: 'POST',
              redirect: 'error',
              headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: selectedModel, messages, temperature, include_usage: true }),
            });
            if (!response.ok) throw new Error('NanoGPT returned HTTP ' + response.status + '.');
            const reply = await response.json();
            meter.pricing = reply.x_nanogpt_pricing;
            meter.usage = reply.usage;
            if (reply.choices?.[0]?.finish_reason !== 'stop') {
              throw new Error('NanoGPT did not return a finished completion.');
            }
            if (typeof reply.choices[0].message?.content !== 'string') {
              throw new Error('The provider returned no file content.');
            }
            return reply;
          },
        });
      },
    });
    return { path, applied, smart: outcome(result, path, original), meter };
  } catch (error) {
    const smart = error === needsModel
      ? { status: 'Model fallback needed', needsModel: true }
      : { status: 'Failed', error: error.message };
    return { path, applied, smart, meter };
  }
}
