import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { paths } from '../safe-migration/check.mjs';

const read = name => readFileSync(new URL('../safe-migration/' + name, import.meta.url), 'utf8');
const start = Object.fromEntries(paths.map(path => [path, read('seed/' + path)]));

test('the recorded diff applies cleanly, changes three files and keeps every query', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'safe-migration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of paths) writeFileSync(join(dir, path), start[path]);
  execFileSync('git', ['apply', '--no-index', '-'], { cwd: dir, input: read('sample.diff') });
  const updated = Object.fromEntries(paths.map(path => [path, readFileSync(join(dir, path), 'utf8')]));
  for (const path of paths) assert.notEqual(updated[path], start[path], path);
  const load = async source => Object.keys((await import('data:text/javascript,' + encodeURIComponent(source))).queries);
  assert.deepEqual(await load(updated['queries.js']), await load(start['queries.js']));
});

test('the page says what it is, and only the worker loads Postgres', () => {
  const page = readFileSync(new URL('../safe-migration.html', import.meta.url), 'utf8');
  assert.match(page, /small sample in your browser, not a live database/);
  assert.match(page, /invented/);
  assert.match(page, /Claude Opus/);
  for (const source of [page, read('page.mjs'), read('check.mjs')]) assert.doesNotMatch(source, /@electric-sql/);
});
