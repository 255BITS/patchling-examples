import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { applyGoal, paths, readProject } from '../game/project.mjs';

const read = name => readFileSync(new URL('../game/' + name, import.meta.url), 'utf8');
const files = Object.fromEntries(paths.map(path => [path, read(path)]));

// Replay a route through the real fixed-step physics using the same inputs as
// the keyboard. A valid file can still leave the beacon out of reach.
function finishLevel(project, jumps) {
  const canvas = { width: 480, height: 240, getContext() {} };
  const document = {
    querySelector: selector => selector === 'canvas' ? canvas : { addEventListener() {} },
    querySelectorAll: () => [],
  };
  const physics = read('preview.js').split('// Draw the landscape')[0];
  const result = runInNewContext(physics + `
    loadLevel(project);
    keyDown('right');
    for (let tick = 0; tick < 440; tick++) {
      if (jumps.includes(tick)) keyDown('jump');
      step(1 / 120);
      held.delete('jump');
    }
    message.textContent;
  `, { document, window: { addEventListener() {} }, project, jumps });
  assert.equal(result, 'Beacon lit! Delivery complete.');
}

test('Copper Ridge has a playable spawn, a destination and two patrolling enemies', () => {
  const { level, rules } = readProject(files);
  const platformAt = x => level.platforms.find(p => x >= p.x && x <= p.x + p.width);
  assert.ok(platformAt(level.spawn.x).y >= level.spawn.y + 13);
  assert.equal(platformAt(level.beacon.x).y, level.beacon.y);
  assert.ok(level.platforms.some(p => p.patrol));
  assert.equal(rules.enemyCount, 2);
});

test('the recorded diff still applies cleanly to both starting files', t => {
  const dir = mkdtempSync(join(tmpdir(), 'beacon-run-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of paths) writeFileSync(join(dir, path), files[path]);
  execFileSync('git', ['apply', '--no-index', '-'], { cwd: dir, input: read('sample.diff') });
  const updated = Object.fromEntries(paths.map(path => [path, readFileSync(join(dir, path), 'utf8')]));
  const seed = readProject(files), sample = readProject(updated);
  assert.equal(sample.level.platforms.length, seed.level.platforms.length + 1);
  assert.equal(sample.level.platforms.filter(p => p.travel > 0).length, 1);
  assert.equal(sample.rules.enemyCount, seed.rules.enemyCount * 2);
  finishLevel(seed, [26, 120, 214, 324]);
  finishLevel(sample, [29, 123, 217, 327]);
});

test('the runtime accepts only the two data files and bounded game values', () => {
  assert.throws(() => readProject({ ...files, 'preview.js': '' }), /project/);
  assert.throws(() => readProject({ 'level.json': files['level.json'] }), /project/);
  assert.throws(() => readProject({ ...files, 'rules.json': '{' }), /rules.json/);
  for (const mutate of [
    rules => { rules.enemyCount = 1.5; },
    rules => { rules.enemyCount = 25; },
    rules => { rules.gravity = 0; },
    rules => { rules.runSpeed = '100'; },
    rules => { rules.script = 'run'; },
  ]) {
    const rules = JSON.parse(files['rules.json']);
    mutate(rules);
    assert.throws(() => readProject({ ...files, 'rules.json': JSON.stringify(rules) }));
  }
  const level = JSON.parse(files['level.json']);
  level.platforms.forEach(p => { p.patrol = false; });
  assert.throws(() => readProject({ ...files, 'level.json': JSON.stringify(level) }), /patrol/);
  level.platforms[0].travel = 15;
  assert.throws(() => readProject({ ...files, 'level.json': JSON.stringify(level) }), /travel/);
});

test('refuses an unexpected patch path before apply', async () => {
  const engine = { parseDiffPerFile: () => [['preview.js', 'patch']] };
  await assert.rejects(applyGoal(engine, files, { sampleDiff: 'patch' }), /Expected a diff/);
});

test('failed multi-file applies leave the original files intact', async () => {
  const engine = {
    parseDiffPerFile: () => paths.map(path => [path, 'patch']),
    smartapply: (_diff, updated) => {
      updated['level.json'] = updated['level.json'].replace('Copper Ridge', 'Fern Hill');
      updated['rules.json'] = 'invalid';
      return updated;
    },
  };
  await assert.rejects(applyGoal(engine, files, { sampleDiff: 'patch' }), /invalid JSON/);
  assert.equal(files['level.json'], read('level.json'));
  assert.equal(files['rules.json'], read('rules.json'));
});
