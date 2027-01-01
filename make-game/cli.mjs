/** The command line that make-game.mjs and make-model.mjs share. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { openBrowser } from './browser.mjs';
import { make, modelAuthor, recordedAuthor } from './patch-loop.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MODEL = 'google/gemini-4-helium';

const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'run';

/** Text goes to a file as it is, a data: URL as the file it holds. */
const write = (path, content) => content && writeFileSync(path, /^data:[^,]*;base64,/.test(content) ? Buffer.from(content.slice(content.indexOf(',') + 1), 'base64') : content);

async function main(kind) {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      offline: { type: 'boolean' }, change: { type: 'string' }, out: { type: 'string' }, rounds: { type: 'string', default: '4' },
      model: { type: 'string', default: MODEL }, effort: { type: 'string', default: '' }, help: { type: 'boolean', short: 'h' },
    },
  });
  const sentence = positionals.join(' ').trim();
  if (options.help || (!options.offline && !sentence && !options.change)) {
    const [example, change] = kind.examples;
    console.log(`Usage
  node ${kind.script} "${example}"
      write a ${kind.noun}, test it and fix it
  node ${kind.script} --change "${change}" --out runs/${slug(example)}
      change a finished ${kind.noun}
  node ${kind.script} --offline
      replay a recorded run without a key

  --out DIR      folder for the run (default: runs/ and the sentence)
  --rounds N     patches at most (default 4)
  --model ID     language model that writes it and its patches (default ${MODEL})
  --effort NAME  reasoning effort, if the model takes one`);
    process.exitCode = options.help ? 0 : 2;
    return;
  }
  const rounds = Number(options.rounds);
  if (!Number.isInteger(rounds) || rounds < 0) throw new Error('--rounds takes a whole number.');
  if (options.change && options.offline) throw new Error('--offline replays a recorded run. Leave out --change.');
  if (options.change && !options.out) throw new Error(`--change needs --out with the folder of a finished ${kind.noun}.`);

  const sample = options.offline ? kind.sample() : null;
  const out = resolve(options.out ?? join(HERE, 'runs', sample?.name ?? slug(sentence)));
  const source = join(out, kind.source);
  let brief = sample?.brief ?? sentence;
  let start = sample?.change && sample.first;
  const change = options.change ?? sample?.change;
  if (options.change) {
    start = readFileSync(source, 'utf8');
    brief = readFileSync(join(out, 'brief.txt'), 'utf8').trim();
  } else if (existsSync(source) && !sample) {
    throw new Error(`${out} already holds a ${kind.noun}. Change it with --change, or choose another --out.`);
  }
  const apiKey = process.env.PATCHLING_LLM_API_KEY || process.env.NANOGPT_API_KEY;
  if (!sample && !apiKey) throw new Error('Set PATCHLING_LLM_API_KEY to a NanoGPT key, or try --offline.');

  const began = Date.now();
  const log = line => console.log(line.startsWith(' ') ? line : `[${((Date.now() - began) / 1000).toFixed(0).padStart(3)}s] ${line}`);
  const patches = join(out, 'patches');
  const batch = options.change ? `change-${began}-` : '';
  mkdirSync(patches, { recursive: true });
  const save = (round, step) => {
    const name = join(patches, batch + round);
    write(name + '.diff', step.diff);
    write(name + kind.extension, step.text && kind.saved(step.text));
    write(name + '.jpg', step.result?.sheet);
    write(name + '.txt', [step.kept ? 'kept' : 'not kept: ' + step.why, step.result?.report, step.left].filter(Boolean).join('\n') + '\n');
  };

  if (start && sample) log(sample.opening);
  const browser = await openBrowser({ three: kind.three });
  try {
    const author = sample ? recordedAuthor(sample) : modelAuthor({ apiKey, model: options.model, effort: options.effort, log });
    const polish = sample ? 0 : undefined;
    const { text, result } = await make({ kind, brief, start, change, author, play: browser.play, rounds, polish, save, log });
    write(join(out, 'brief.txt'), (change ? `${brief}\nLater change: ${change}` : brief) + '\n');
    write(source, text);
    write(join(out, 'report.txt'), result.report + '\n');
    for (const [name, content] of Object.entries(kind.files({ brief, text, result }))) write(join(out, name), content);
    log(result.done ? 'Every check holds.' : 'Some checks still fail:');
    for (const line of result.failures) log('  ' + line);
    console.log(`\nOpen it: ${join(out, kind.opens)}`);
    if (!result.done) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

/** Runs the command when the script was started, and does nothing when it was imported. */
export function runCli(kind, url) {
  if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(url)) {
    main(kind).catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
