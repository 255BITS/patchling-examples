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
import { readFileSync } from 'node:fs';
import { runCli } from './cli.mjs';
import { contactSheet, failures, finished, gamePage, playtest, report } from './playtest.mjs';

const FILE = 'index.html';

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

const goal = ({ brief, result, change, trouble }) => `This page is a game made for the brief below. It was played in a real browser. ${change ? 'Make the requested change.' : 'Improve it.'}

BRIEF
${brief}

${CONTRACT}

PLAYTEST
${result.report}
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

const read = name => readFileSync(new URL('./sample/' + name, import.meta.url), 'utf8');

export const game = {
  script: 'make-game.mjs', noun: 'game', file: FILE, source: 'source.html', extension: '.html', opens: 'game.html',
  examples: ['A frog crosses a pond at night', 'Add a second pond with ice'],
  system: BUILD,
  goal,
  read: pageOf,
  saved: gamePage,
  async test(play, html) {
    const result = await playtest(play, html);
    return { ...result, done: finished(result), usable: result.checks.runs, failures: failures(result), report: report(result), sheet: await contactSheet(play, result) };
  },
  files: ({ text, result }) => ({ 'game.html': gamePage(text), 'map.jpg': result.map.picture, 'cast.jpg': result.cast.picture }),
  sample: () => ({ name: 'lantern-harbor', opening: 'Opening the recorded game', brief: read('brief.txt').trim(), first: read('before.html'), diffs: [read('repair.diff')] }),
};

runCli(game, import.meta.url);
