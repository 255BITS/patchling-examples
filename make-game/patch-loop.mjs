/**
 * The loop behind make-game.mjs and make-model.mjs. A model writes one file, a real browser tests it, and
 * the model repairs it with diffs that Patchling applies. The best version so far is always kept.
 */
import { buildEnvironment, callLlm, generateDiff, parseDiffPerFile, smartapply } from 'patchling';

const MERGE_MODEL = 'tencent/hy4-flash'; // Mends a part of a diff that no longer fits its place.

/**
 * Applies a diff to the one file. When a part does not fit, the others still go in, because one stale
 * line should not waste a whole paid answer. The test then judges the result.
 * Throws when nothing fits or another file is touched. Returns the text and the parts that are left.
 */
export async function applyPatch(diff, file, text, options) {
  const targets = parseDiffPerFile(diff).map(([path]) => path);
  if (!targets.length) throw new Error('The reply held no diff.');
  const other = targets.find(path => path !== file);
  if (other) throw new Error(`The diff changes ${other}. Only ${file} exists.`);
  const parts = diff.split(/^(?=@@ )/m).filter(part => part.startsWith('@@ ')).map(part => part.replace(/\n(?:```|diff --git |--- )[\s\S]*$/, '\n').trimEnd());
  const missed = [];
  let next = text;
  for (const part of parts) {
    // A part that fits is applied here. Only one that does not goes to the merge model.
    const made = await smartapply(`--- a/${file}\n+++ b/${file}\n${part}\n`, { [file]: next }, options).then(files => files[file], () => null);
    if (made?.trim()) next = made;
    else missed.push(part);
  }
  if (next === text) throw new Error(missed.length ? `No part of the diff fits ${file}.` : 'The diff changed nothing.');
  return { text: next, missed };
}

/**
 * Write, test, repair.
 * @param {object} job
 * @param {object} job.kind what is made: `game` in make-game.mjs or `model` in make-model.mjs
 * @param {string} job.brief
 * @param {string} [job.start] a finished file to work on instead of a new one
 * @param {string} [job.change] what to change in it
 * @param {{ write(system: string, brief: string): Promise<string>, repair(goal: string, file: string, text: string, sheet: string | null): Promise<string>, merge: object }} job.author
 * @param {(html: string, method: string, args?: any[]) => Promise<any>} job.play from openBrowser()
 * @param {(round: number, step: object) => void} [job.save] gets every version, kept or not
 */
export async function make({ kind, brief, start, change = '', author, play, rounds = 4, polish = start ? 0 : kind.polish ?? 0, save = () => {}, log = () => {} }) {
  let text = start;
  if (!text) {
    log(author.opening ?? `Writing the ${kind.noun}`);
    text = kind.read(await author.write(kind.system, brief));
    if (!text) throw new Error(`The model answered without a ${kind.noun}. Try again or choose a stronger model.`);
  }
  log('Testing it');
  let best = { text, result: await kind.test(play, text) };
  save(0, { ...best, kept: true });

  let trouble = '';
  for (let round = 1; round <= rounds && (change || !best.result.done || polish > 0); round++) {
    const { done } = best.result;
    for (const line of best.result.failures) log('  ' + line);
    log(`Patch ${round}: ${change ? 'making the change' : done ? 'improving it' : 'fixing what failed'}`);
    if (done && !change) polish--;
    let diff = '';
    let next, missed;
    try {
      diff = await author.repair(kind.goal({ brief, result: best.result, change, trouble }), kind.file, best.text, best.result.sheet);
      ({ text: next, missed } = await applyPatch(diff, kind.file, best.text, author.merge));
    } catch (error) {
      if (error.fatal) {
        // The version so far is paid for. A request that fails does not lose it.
        if (change) throw error;
        log('  The request failed, so this is the last version: ' + error.message.split('\n')[0]);
        break;
      }
      trouble = `It was not applied: ${error.message}\n${diff.slice(0, 6000)}`;
      save(round, { diff, kept: false, why: error.message });
      log('  Sent back: ' + error.message.split('\n')[0]);
      continue;
    }
    const left = missed.length ? `These parts match no lines of ${kind.file} and are not in it:\n` + missed.join('\n').slice(0, 6000) : '';
    if (left) log(`  ${missed.length} part${missed.length === 1 ? ' does' : 's do'} not fit and will be sent back`);
    log('Testing it again');
    const result = await kind.test(play, next);
    // A change may cost a check for one round. The patches after it bring the check back.
    const kept = result.score >= best.result.score || (!!change && result.usable);
    const why = kept ? '' : 'It scored lower than the version before it.';
    save(round, { diff, text: next, result, kept, why, left });
    if (kept) {
      best = { text: next, result };
      change = '';
      trouble = left;
    } else {
      trouble = `It made the ${kind.noun} worse and was undone:\n` + result.failures.join('\n');
      log('  Undone: ' + why);
    }
  }
  if (change) throw new Error('The change could not be made. ' + trouble.split('\n')[0]);
  return best;
}

/** Asks a model. Every request is billed to the key. */
export function modelAuthor({ apiKey, model, effort, log }) {
  const settings = { apiKey, model, reasoningEffort: effort || undefined, onToken: () => {} };
  const used = (tokensIn, tokensOut) => log(`  model: ${tokensIn ?? '?'} tokens in, ${tokensOut ?? '?'} out`);
  return {
    merge: { apiKey, model: MERGE_MODEL },
    async write(system, brief) {
      const reply = await callLlm({ ...settings, messages: [{ role: 'system', content: system }, { role: 'user', content: 'BRIEF\n' + brief }] });
      used(reply.usage?.prompt_tokens, reply.usage?.completion_tokens);
      return reply.choices[0].message.content;
    },
    repair: (goal, file, text, sheet) => generateDiff(buildEnvironment({ [file]: text }), goal, {
      ...settings,
      images: sheet ? [{ media_type: 'image/jpeg', data: sheet.split(',')[1] }] : null,
      onUsage: usage => used(usage.promptTokens, usage.completionTokens),
    }).catch(error => { throw Object.assign(error, { fatal: true }); }),
  };
}

/** Plays back a recorded run. Sends nothing. */
export function recordedAuthor({ first, diffs, opening }) {
  const left = [...diffs];
  return {
    opening,
    merge: { model: 'none', apiKey: 'none', callLlmForApply: async () => { throw new Error('A recorded run does not ask a model.'); } },
    write: async () => first,
    repair: async () => left.shift() ?? '',
  };
}
