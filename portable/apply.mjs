import { readFileSync } from 'node:fs';
import { applyAnchored } from 'patchling';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const files = Object.fromEntries(
  ['docs/usage.md', 'settings.toml'].map(path => [path, read(`project/${path}`)]),
);

const updated = applyAnchored(read('change.patch'), files);
for (const path of Object.keys(updated).sort()) {
  process.stdout.write(`== ${path}\n${updated[path]}`);
}

let refused;
try {
  applyAnchored(read('stale.patch'), files);
} catch (error) {
  // Every local refusal is a SyntaxError. Newer versions add code and path.
  if (!(error instanceof SyntaxError)) throw error;
  refused = error;
}
if (!refused) throw new Error('The stale patch was applied');
console.log(`== stale.patch\nrefused: ${refused.code ?? 'no code in this version'} ${refused.path ?? ''}`.trimEnd());
