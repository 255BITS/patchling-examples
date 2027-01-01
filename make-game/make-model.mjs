#!/usr/bin/env node
/**
 * Turn one sentence into an animated 3D model.
 *
 *     node make-model.mjs "A stout knight with a red plume. Clips: idle, walk, attack"
 *     node make-model.mjs --offline
 *
 * A model writes the figure as a small program that stacks solids and moves them. Chromium builds it,
 * checks it and takes pictures. The pictures go back to the model, and Patchling applies its diffs.
 * The result is a GLB file with named parts and clips, and a page that shows it moving.
 */
import { readFileSync } from 'node:fs';
import { runCli } from './cli.mjs';
import { modelKit } from './model-kit.mjs';
import { RULES } from './playtest.mjs';
import { CLIPS, SOLIDS, stageKit } from './stage-kit.mjs';
import { viewer } from './viewer.mjs';

const FILE = 'sculpture.js';

const CONTRACT = `HOW THE CODE MUST WORK
1. Plain JavaScript, no HTML. No network, libraries, clock or Math.random.
2. It sets
   window.sculpture = {
     build({ group, box, ball, tube, lathe, extrude, pipe, ring, mesh }) { return group({ name: "robot" }, ...); },
     clips: { idle: { ... }, walk: { ... } }      // {} for a model that does not move
   };
3. ${SOLIDS}
4. ${CLIPS}
5. Every part that a clip moves has a name of its own. The model stands on y = 0 around x = 0, z = 0. Under 60000 triangles.
6. \`detail: 8\` to 32 sets how round a solid is.`;

const BUILD = `You are a 3D artist who models with code. Plan the proportions first. Build the figure from many well-placed solids that overlap, so that no gaps show, with large, middle and small shapes and one limited palette. Give everything that can move its own named group, placed at its joint. Animate with weight: hips and body move too, and everything follows with a delay.

${CONTRACT}

Reply with the complete code in one \`\`\`js block and nothing after it.`;

const CHECKS = {
  runs: 'the code runs',
  clean: 'no errors',
  solid: 'it has a surface and not too many triangles',
  grounded: 'it stands on the ground',
  parts: 'clips move parts that exist, and names are used once',
  moves: 'every clip moves',
  loops: 'every clip repeats without a jump',
};

const goal = ({ brief, result, change, trouble }) => `${FILE} makes a 3D model for the brief below. It was run, and this is what came out.

BRIEF
${brief}

${CONTRACT}

RESULT
${result.report}
${trouble ? `\nYOUR LAST DIFF\n${trouble}\n` : ''}${change ? `\nREQUESTED CHANGE\n${change}\n` : ''}
The picture shows your model from four sides, then one row for each clip. Look at it as a demanding art director: proportions, gaps between parts, limbs that join well, poses, silhouette, color and detail. ${change
    ? 'Make the requested change completely and keep everything else as it is. Fix every failure.'
    : result.done ? 'Everything runs. Name for yourself the three weakest things, then change exactly those.'
      : 'Fix every failure first. Then improve what looks weakest.'} Change ${FILE} with small hunks and copy the context lines exactly.`;

/** The code inside a reply: the longest fenced block that sets the model, or bare code. */
export function codeOf(reply) {
  const sets = text => /\bsculpture\s*=/.test(text);
  const blocks = [...String(reply).matchAll(/```[a-z]*[ \t]*\r?\n([\s\S]*?)(?:\r?\n```|$)/gi)].map(m => m[1]).filter(sets);
  if (blocks.length) return blocks.sort((a, b) => b.length - a.length)[0];
  return !/```/.test(reply) && sets(reply) ? String(reply) : null;
}

/** The page that runs the code. The kits stand in front of it in scripts of their own, so broken code cannot stop them. */
const modelPage = code => `<!doctype html><meta http-equiv="Content-Security-Policy" content="${RULES}">`
  + `<script>(${modelKit})()</script><script>(${stageKit})()</script>`
  + `<script>\n${code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}\n</script>`;

async function test(play, code) {
  let out;
  try { out = (await play(modelPage(code), 'sculpture')) || {}; } catch (error) { out = { errors: [String(error?.message || error).slice(0, 300)] }; }
  // The page is a model's work: take files from it only as files.
  const base64 = /^[A-Za-z0-9+/=]+$/;
  const picture = (src, type) => (typeof src === 'string' && src.startsWith(type) && base64.test(src.slice(type.length)) ? src : null);
  const glb = typeof out.model === 'string' && base64.test(out.model) ? 'data:model/gltf-binary;base64,' + out.model : null;
  const image = picture(out.image, 'data:image/png;base64,');
  const sheet = picture(out.look, 'data:image/jpeg;base64,');
  const errors = (out.errors || []).map(String);
  const checks = { runs: !!(glb && image), clean: !errors.length };
  for (const name of Object.keys(CHECKS).slice(2)) checks[name] = out.found?.[name]?.ok === true;
  const lines = Object.entries(CHECKS).map(([name, words]) => {
    const why = checks[name] ? '' : out.found?.[name]?.why;
    return `${checks[name] ? 'ok  ' : 'FAIL'}  ${words}${why ? ': ' + why : ''}`;
  }).concat(errors.map(error => 'error: ' + error));
  const facts = out.info ? [`size ${out.info.size.join(' × ')} m, ${out.info.triangles} triangles`,
    ...out.info.clips.map(clip => `clip ${clip.name}, ${clip.seconds} s${clip.loop === false ? ', plays once' : ''}`)] : [];
  const score = Object.values(checks).filter(Boolean).length;
  return {
    checks, score, glb, image, sheet, done: score === Object.keys(CHECKS).length, usable: checks.runs,
    failures: lines.filter(line => /^(?:FAIL|error)/.test(line)), report: [...lines, ...facts].join('\n'),
  };
}

const read = name => readFileSync(new URL('./sample/knight/' + name, import.meta.url), 'utf8');

export const model = {
  script: 'make-model.mjs', noun: '3D model', file: FILE, source: FILE, extension: '.js', opens: 'view.html', three: true,
  polish: 1, // The checks cannot see whether it looks good, so the model always gets one look at its work.
  examples: ['A stout knight with a red plume. Clips: idle, walk, attack', 'Give it a gold crown'],
  system: BUILD,
  goal,
  read: codeOf,
  saved: code => code,
  test,
  files: ({ brief, result }) => ({ 'model.glb': result.glb, 'model.png': result.image, 'sheet.jpg': result.sheet, 'view.html': result.glb && viewer(brief, result.glb) }),
  sample: () => ({
    name: 'knight', opening: 'Opening the recorded model', brief: read('brief.txt').trim(), first: read('sculpture.js'),
    change: 'Give the knight a gold crown that sits on the helmet around the plume. It moves with the head.', diffs: [read('crown.diff')],
  }),
};

runCli(model, import.meta.url);
