import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { check, parseReply, paths, promiseOf, report, summary } from '../row-guard/check.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const files = Object.fromEntries(paths.map(path => [path, read('row-guard/start/' + path)]));

test('the four recorded diffs apply in order and change only the migrations', t => {
  const dir = mkdtempSync(join(tmpdir(), 'row-guard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'migrations'));
  for (const path of paths) writeFileSync(join(dir, path), files[path]);
  const now = path => readFileSync(join(dir, path), 'utf8');
  const rights = 'revoke all on profiles, crews, crew_members, tasks, journal, dues from anon, authenticated;';
  const counters = 'revoke all on sequence crews_id_seq, tasks_id_seq, journal_id_seq, dues_id_seq\n  from anon, authenticated;';
  const numbers = 'grant insert (crew_id, title, done, added_by), update (crew_id, title, done, added_by) on tasks to authenticated;';
  for (const [name, tablesClosed, countersClosed, numbersClosed] of [['1.md'], ['2.md', true], ['3.md', true, true], ['4.md', true, true, true]]) {
    const { words, diff } = parseReply(read('row-guard/replies/' + name));
    assert.ok(words, name);
    for (const [, path] of diff.matchAll(/^\+\+\+ b\/(.+)$/gm)) assert.match(path, /^migrations\//);
    execFileSync('git', ['apply', '--no-index', '-'], { cwd: dir, input: diff });
    assert.equal(now('migrations/002_policies.sql').includes(rights), !!tablesClosed, name);
    assert.equal(now('migrations/002_policies.sql').includes(counters), !!countersClosed, name);
    assert.equal(now('migrations/002_policies.sql').includes(numbers), !!numbersClosed, name);
  }
  assert.match(now('migrations/002_policies.sql'), /alter table journal enable row level security;/);
  assert.equal(now('who-can-do-what.md'), files['who-can-do-what.md']);
});

// A stand-in for Postgres that refuses every attempt, or the text it is told to refuse.
function fakePostgres(refuse) {
  const log = { begun: 0, undone: 0, closed: 0 };
  let attempt = false;
  const db = {
    async exec(text) {
      if (text.startsWith('begin;')) { log.begun++; attempt = true; return []; }
      if (text === 'rollback') { log.undone++; attempt = false; return []; }
      if (refuse ? text === refuse : attempt) throw new Error('refused');
      return [{ rows: [], affectedRows: 1 }];
    },
    async query() { return { rows: [] }; },
    async close() { log.closed++; },
  };
  return { log, PGlite: { create: async () => db } };
}

test('a database that refuses everything has no leaks, and the check still fails it', async () => {
  const { PGlite, log } = fakePostgres(), seen = [];
  const { done, report: message } = await check(PGlite, files, attempt => seen.push(attempt));
  assert.deepEqual(seen, done);
  assert.ok(done.some(one => one.leak) && done.some(one => !one.leak));
  for (const one of done) assert.equal(one.ok, one.leak, `${one.who} ${one.where} ${one.what}`);
  assert.doesNotMatch(message, /LEAKS/);
  assert.match(message, /OWN WORK THAT GOES WRONG\n- profiles: Dee, who has just signed up, should create a profile: refused/);
  assert.deepEqual(log, { begun: done.length, undone: done.length, closed: 1 });
});

test('a migration that does not run is named and the database is closed', async () => {
  const path = 'migrations/002_policies.sql', { PGlite, log } = fakePostgres(files[path]);
  await assert.rejects(check(PGlite, files), { message: `The migrations do not run. ${path}: refused` });
  assert.equal(log.closed, 1);
});

test('the message names each leak, and the summary counts leaks and failed jobs', () => {
  const one = (who, where, what, ok, leak = true) => ({ who, where, what, ok, leak, got: 'rows reached 0, expected 1' });
  const passed = one('Cai', 'tasks', 'add a task', true, false), failed = one('Cai', 'tasks', 'add a task', false, false);
  const empty = ['tasks', 'dues'].map(where => one('Ben', where, 'empty the whole table', false));
  assert.match(report([...empty, passed]), /- Ben, who is in another crew, can empty these whole tables with TRUNCATE: tasks, dues\.\n\n1 of 3 attempts end as promised\./);
  assert.match(report([one('visitor', 'journal', 'read', false)]), /- journal: A signed-out visitor can read\./);
  assert.match(report([one('visitor', 'journal', 'attach a trigger', false)]), /- A signed-out visitor can attach a trigger to these tables: journal\./);
  const back = report([one('visitor', 'dues_id_seq', 'set back the counter', false), passed]);
  assert.match(back, /^LEAKS IN THE COUNTERS: .+\n- A signed-out visitor can set these counters back to their first number with setval: dues_id_seq\./);
  assert.match(report([passed], ['is_crew_member']), /what this change adds: is_crew_member\.$/);
  assert.equal(summary([...empty, passed]), '2 of 3 attempts end wrongly: 2 leaks.');
  assert.equal(summary([...empty, failed]), '3 of 3 attempts end wrongly: 2 leaks and 1 failed job.');
  assert.equal(summary([passed, passed]), 'All 2 attempts end as promised.');
});

test('every row of the grid has its promise in who-can-do-what.md', () => {
  for (const promise of ['Signed out', ...Object.values(promiseOf)]) assert.ok(files['who-can-do-what.md'].includes(`\n- **${promise}.** `), promise);
});

test('the page types in no result', () => {
  for (const name of ['row-guard.html', 'row-guard/page.mjs', 'README.md']) assert.doesNotMatch(read(name), /\b\d+ (of \d+ )?attempts end/, name);
});
