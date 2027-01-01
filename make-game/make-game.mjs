#!/usr/bin/env node
/**
 * Turn one sentence into a browser game that has been won.
 *
 *     node make-game.mjs "A frog crosses a pond at night"
 *     node make-game.mjs --offline
 *
 * A model writes the first version. Chromium plays it. What went wrong goes back to the model,
 * which answers with a diff, and Patchling applies it. A new version replaces the best one only
 * if it scores at least as well. It stops when every check holds.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildEnvironment, callLlm, generateDiff, parseDiffPerFile, smartapply } from 'patchling';
import { openBrowser } from './browser.mjs';
import { contactSheet, failures, finished, gamePage, playtest, report } from './playtest.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FILE = 'index.html';
const MODEL = 'google/gemini-4-helium';
const MERGE_MODEL = 'tencent/hy4-flash'; // Mends a hunk that no longer fits its place.

const CONTRACT = `HOW THE PAGE MUST WORK
1. One HTML document with everything inline. No network, libraries, web fonts, storage, alert or prompt.
2. One <canvas id="game" width="960" height="540">. CSS scales it to fit the window and keeps its shape. Draw everything on it. Text is at least 16 px and never touches other text, a picture or the edge of its box.
3. Arrow keys and WASD move, Space is the main action, Enter starts and restarts. Touch also works.
4. requestAnimationFrame drives the game. Movement uses elapsed time, capped at 50 ms per frame. Use performance.now, setTimeout and Math.random normally.
5. Set window.game before the first frame:
   window.game = {
     state(),     // plain JSON: { scene: "title" | "play" | "won" | "lost", player: { x, y, ... }, ... } with everything the plays need
     show(name),  // stops the loop and draws one picture that fills the canvas.
                  // "map": the whole world, scaled to fit, using the game's own drawing code.
                  // "cast": every character, creature and moving object, one labelled row each, with the frames of each animation side by side.
     plays: [     // 4 to 6 scripted playtests. Each runs on a freshly loaded page with a virtual clock and a fixed random seed.
       { name: "walls stop the player", steps: [["tap","Enter"],["ArrowRight",800],["wait",300],["ArrowUp+Space",200]],
         check: (before, after) => after.player.x < 400 || "walked through the wall, x = " + after.player.x },
       { name: "win", seconds: 240, steps: (state, tick) => ["ArrowRight"], check: (before, after) => after.scene === "won" || "stuck at ..." }
     ]
   };
   Each play may take up to 300 seconds of game time. Steps are holds [keys, milliseconds], ["tap", key], ["wait", ms] or ["click", x, y] in canvas pixels. Keys use KeyboardEvent.code names.
   Steps can also be an autopilot function. It gets a copy of state() every 100 ms and returns the keys to hold, or null to stop. It runs for at most \`seconds\`.
   One play named "win" must use an autopilot that starts on the title screen and really wins by pressing keys. Its key presses are recorded and replayed without it, so it cannot touch the game's variables. Give it path finding over the map if it needs to steer.
   Also test movement, a wall or edge, the main action and a way to lose.`;

const BUILD = `You build small, finished browser games and do the whole job yourself. Plan the world as real map data. Draw the terrain, characters and objects in code, with a consistent style, light and depth. Animate them with real poses: legs that step, bodies that lean, squash and settle, water and plants that move. Then write the rules, the feedback and the ending, and scripted plays that prove it works.

${CONTRACT}

Reply with the complete page in one \`\`\`html block and nothing after it.`;

export const repairGoal = ({ brief, result, change, trouble }) => `This page is a game made for the brief below. It was played in a real browser. ${change ? 'Make the requested change.' : 'Improve it.'}

BRIEF
${brief}

${CONTRACT}

PLAYTEST
${report(result)}
${result.plays.filter(p => !p.ok && p.after).map(p => `state after "${p.name}": ${JSON.stringify(p.after).slice(0, 700)}\n`).join('')}${trouble ? `\nYOUR LAST DIFF\n${trouble}\n` : ''}${change ? `\nREQUESTED CHANGE\n${change}\n` : ''}
The picture shows what the playtest saw. Look at it as a player would. ${change
    ? 'Make the requested change completely, and add or adjust the plays so that they prove it. Fix every failure.'
    : 'First fix every failure. Then improve the one or two things that hurt the game most: a map that is hard to read, stiff or missing animation, weak drawing, unclear goals, poor feel.'} Keep what already works. Change ${FILE} with small hunks and copy the context lines exactly.`;

/** The page inside a reply: the longest fenced block that looks like one, or a bare document. */
export function pageOf(reply) {
  const looks = text => /<canvas|<script/i.test(text);
  const blocks = [...String(reply).matchAll(/```[a-z]*[ \t]*\r?\n([\s\S]*?)(?:\r?\n```|$)/gi)].map(m => m[1]).filter(looks);
  if (blocks.length) return blocks.sort((a, b) => b.length - a.length)[0];
  return !/```/.test(reply) && looks(reply) ? String(reply) : null;
}

/**
 * Applies a diff to the page. When a part does not fit, the others still go in, because one stale line
 * should not waste a whole paid answer. The playtest then judges the result.
 * Throws when nothing fits or another file is touched. Returns the page and the parts that are left.
 */
export async function applyRepair(diff, html, options) {
  const targets = parseDiffPerFile(diff).map(([path]) => path);
  if (!targets.length) throw new Error('The reply held no diff.');
  const other = targets.find(path => path !== FILE);
  if (other) throw new Error(`The diff changes ${other}. Only ${FILE} exists.`);
  const parts = diff.split(/^(?=@@ )/m).filter(part => part.startsWith('@@ ')).map(part => part.replace(/\n(?:```|diff --git |--- )[\s\S]*$/, '\n').trimEnd());
  const missed = [];
  let next = html;
  for (const part of parts) {
    // A part that fits is applied here. Only one that does not goes to the merge model.
    const page = await smartapply(`--- a/${FILE}\n+++ b/${FILE}\n${part}\n`, { [FILE]: next }, options).then(files => files[FILE], () => null);
    if (page?.trim()) next = page;
    else missed.push(part);
  }
  if (next === html) throw new Error(missed.length ? 'No part of the diff fits the page.' : 'The diff changed nothing.');
  return { html: next, missed };
}

/**
 * Build, play, repair.
 * @param {object} job
 * @param {string} job.brief what the game is
 * @param {string} [job.start] a finished page to work on instead of a new one
 * @param {string} [job.change] what to change in it
 * @param {{ build(brief: string): Promise<string>, repair(goal: string, html: string, sheet: string | null): Promise<string>, merge: object }} job.author
 * @param {(html: string, method: string, args?: any[]) => Promise<any>} job.play
 * @param {(round: number, step: object) => void} [job.save] gets every version, kept or not
 */
export async function makeGame({ brief, start, change = '', author, play, rounds = 4, save = () => {}, log = () => {} }) {
  let html = start;
  if (!html) {
    log(author.opening ?? 'Writing the game');
    html = pageOf(await author.build(brief));
    if (!html) throw new Error('The model answered without a page. Try again or choose a stronger model.');
  }
  log('Playing it');
  let best = { html, result: await playtest(play, html) };
  best.sheet = await contactSheet(play, best.result);
  save(0, { ...best, kept: true });

  let trouble = '';
  for (let round = 1; round <= rounds && (change || !finished(best.result)); round++) {
    for (const line of failures(best.result)) log('  ' + line);
    log(`Patch ${round}: ${change ? 'making the change' : 'fixing what failed'}`);
    let diff = '';
    let next, missed;
    try {
      diff = await author.repair(repairGoal({ brief, result: best.result, change, trouble }), best.html, best.sheet);
      ({ html: next, missed } = await applyRepair(diff, best.html, author.merge));
    } catch (error) {
      if (error.fatal) {
        // The game so far is paid for. A request that fails does not lose it.
        if (change) throw error;
        log('  The request failed, so this is the last version: ' + error.message.split('\n')[0]);
        break;
      }
      trouble = `It was not applied: ${error.message}\n${diff.slice(0, 6000)}`;
      save(round, { diff, kept: false, why: error.message });
      log('  Sent back: ' + error.message.split('\n')[0]);
      continue;
    }
    const left = missed.length ? 'These parts match no lines of the page and are not in it:\n' + missed.join('\n').slice(0, 6000) : '';
    if (left) log(`  ${missed.length} part${missed.length === 1 ? ' does' : 's do'} not fit and will be sent back`);
    log('Playing it again');
    const result = await playtest(play, next);
    // A change may cost a check for one round. The patches after it bring the check back.
    const kept = result.score >= best.result.score || (!!change && result.checks.runs);
    const why = kept ? '' : 'It scored lower than the version before it.';
    const sheet = kept ? await contactSheet(play, result) : null;
    save(round, { diff, html: next, result, sheet, kept, why, left });
    if (kept) {
      best = { html: next, result, sheet };
      change = '';
      trouble = left;
    } else {
      trouble = 'It made the game worse and was undone:\n' + failures(result).join('\n');
      log('  Undone: ' + why);
    }
  }
  if (change) throw new Error('The change could not be made. ' + trouble.split('\n')[0]);
  return best;
}

/** Asks a model. Every request is billed to the key. */
function modelAuthor({ apiKey, model, effort, log }) {
  const settings = { apiKey, model, reasoningEffort: effort || undefined };
  const fatal = error => { throw Object.assign(error, { fatal: true }); };
  const used = (what, usage) => log(`  ${what}: ${usage.in ?? '?'} tokens in, ${usage.out ?? '?'} out`);
  return {
    merge: { apiKey, model: MERGE_MODEL },
    async build(brief) {
      const reply = await callLlm({ ...settings, onToken: () => {}, messages: [{ role: 'system', content: BUILD }, { role: 'user', content: 'BRIEF\n' + brief }] });
      used('model', { in: reply.usage?.prompt_tokens, out: reply.usage?.completion_tokens });
      return reply.choices[0].message.content;
    },
    repair: (goal, html, sheet) => generateDiff(buildEnvironment({ [FILE]: html }), goal, {
      ...settings,
      onToken: () => {},
      images: sheet ? [{ media_type: 'image/jpeg', data: sheet.split(',')[1] }] : null,
      onUsage: u => used('model', { in: u.promptTokens, out: u.completionTokens }),
    }).catch(fatal),
  };
}

/** Replays the recorded run in sample/. Sends nothing. */
export function recordedAuthor() {
  const read = name => readFileSync(join(HERE, 'sample', name), 'utf8');
  const diffs = [read('repair.diff')];
  const refuse = async () => { throw new Error('The recorded run does not ask a model.'); };
  return {
    brief: read('brief.txt').trim(),
    opening: 'Opening the recorded game',
    merge: { model: 'none', apiKey: 'none', callLlmForApply: refuse },
    build: async () => read('before.html'),
    repair: async () => diffs.shift() ?? '',
  };
}

const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'game';

async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      offline: { type: 'boolean' }, change: { type: 'string' }, out: { type: 'string' }, rounds: { type: 'string', default: '4' },
      model: { type: 'string', default: MODEL }, effort: { type: 'string', default: '' }, help: { type: 'boolean', short: 'h' },
    },
  });
  const sentence = positionals.join(' ').trim();
  if (options.help || (!options.offline && !sentence && !options.change)) {
    console.log(`Usage
  node make-game.mjs "A frog crosses a pond at night"     write a game, play it and fix it
  node make-game.mjs --change "Add ice" --out runs/a-frog  change a finished game
  node make-game.mjs --offline                             replay a recorded run without a key

  --out DIR      folder for the run (default: runs/ and the sentence)
  --rounds N     patches at most (default 4)
  --model ID     model for the game and its patches (default ${MODEL})
  --effort NAME  reasoning effort, if the model takes one`);
    process.exitCode = options.help ? 0 : 2;
    return;
  }
  const rounds = Number(options.rounds);
  if (!Number.isInteger(rounds) || rounds < 0) throw new Error('--rounds takes a whole number.');
  if (options.change && !options.out) throw new Error('--change needs --out with the folder of a finished game.');

  const recorded = options.offline ? recordedAuthor() : null;
  const out = resolve(options.out ?? join(HERE, 'runs', recorded ? 'lantern-harbor' : slug(sentence)));
  let brief = recorded?.brief ?? sentence;
  let start;
  if (options.change) {
    start = readFileSync(join(out, 'source.html'), 'utf8');
    brief = readFileSync(join(out, 'brief.txt'), 'utf8').trim();
  } else if (existsSync(join(out, 'source.html')) && !recorded) {
    throw new Error(`${out} already holds a game. Change it with --change, or choose another --out.`);
  }
  const apiKey = process.env.PATCHLING_LLM_API_KEY || process.env.NANOGPT_API_KEY;
  if (!recorded && !apiKey) throw new Error('Set PATCHLING_LLM_API_KEY to a NanoGPT key, or try --offline.');

  const began = Date.now();
  const log = line => console.log(line.startsWith(' ') ? line : `[${((Date.now() - began) / 1000).toFixed(0).padStart(3)}s] ${line}`);
  const picture = (name, url) => url && writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
  const batch = options.change ? `change-${Date.now()}-` : '';
  mkdirSync(join(out, 'patches'), { recursive: true });
  const save = (round, step) => {
    const name = join(out, 'patches', batch + round);
    if (step.diff) writeFileSync(name + '.diff', step.diff);
    if (step.html) writeFileSync(name + '.html', gamePage(step.html));
    writeFileSync(name + '.txt', [step.kept ? 'kept' : 'not kept: ' + step.why, step.result && report(step.result), step.left].filter(Boolean).join('\n') + '\n');
    picture(join('patches', batch + round + '.jpg'), step.sheet);
  };

  const browser = await openBrowser();
  try {
    const author = recorded ?? modelAuthor({ apiKey, model: options.model, effort: options.effort, log });
    const { html, result } = await makeGame({ brief, start, change: options.change, author, play: browser.play, rounds, save, log });
    writeFileSync(join(out, 'brief.txt'), (options.change ? `${brief}\nLater change: ${options.change}` : brief) + '\n');
    writeFileSync(join(out, 'source.html'), html);
    writeFileSync(join(out, 'game.html'), gamePage(html));
    writeFileSync(join(out, 'report.txt'), report(result) + '\n');
    picture('map.jpg', result.map.picture);
    picture('cast.jpg', result.cast.picture);
    log(finished(result) ? 'Every check holds.' : 'Some checks still fail:');
    for (const line of failures(result)) log('  ' + line);
    console.log(`\nPlay it: ${join(out, 'game.html')}`);
    if (!finished(result)) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
