export const paths = ['level.json', 'rules.json'];
export const stage = { width: 480, height: 240 };

function fields(value, names, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== names.length || !names.every(name => Object.hasOwn(value, name))) {
    throw new Error(`${label} must contain ${names.join(', ')}.`);
  }
}

function number(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
}

function point(value, label) {
  fields(value, ['x', 'y'], label);
  number(value.x, 0, stage.width - 10, label + '.x');
  number(value.y, 0, stage.height - 12, label + '.y');
}

export function readProject(files) {
  fields(files, paths, 'The project');
  const parsed = paths.map(path => {
    if (typeof files[path] !== 'string' || files[path].length > 32000) throw new Error('Invalid file: ' + path);
    try { return JSON.parse(files[path]); }
    catch { throw new Error(path + ' contains invalid JSON.'); }
  });
  const [level, rules] = parsed;
  fields(level, ['name', 'spawn', 'beacon', 'platforms'], 'level.json');
  if (typeof level.name !== 'string' || !level.name.trim() || level.name.length > 60) {
    throw new Error('Use a level name of 1–60 characters.');
  }
  point(level.spawn, 'spawn');
  point(level.beacon, 'beacon');
  if (!Array.isArray(level.platforms) || !level.platforms.length || level.platforms.length > 40) {
    throw new Error('Use 1–40 platforms.');
  }
  for (const p of level.platforms) {
    fields(p, ['x', 'y', 'width', 'travel', 'patrol'], 'Each platform');
    number(p.width, 16, stage.width, 'Platform width');
    number(p.x, 0, stage.width - p.width, 'Platform x');
    number(p.y, 20, stage.height - 4, 'Platform y');
    number(p.travel, 0, Math.min(p.x, stage.width - p.width - p.x), 'Horizontal travel');
    if (typeof p.patrol !== 'boolean') throw new Error('Platform patrol must be true or false.');
  }
  fields(rules, ['enemyCount', 'enemySpeed', 'runSpeed', 'jumpSpeed', 'gravity'], 'rules.json');
  number(rules.enemyCount, 0, 24, 'Enemy count');
  if (!Number.isInteger(rules.enemyCount)) throw new Error('Enemy count must be a whole number.');
  if (rules.enemyCount && !level.platforms.some(p => p.patrol)) throw new Error('Enemies need a patrol platform.');
  number(rules.enemySpeed, 1, 150, 'Enemy speed');
  number(rules.runSpeed, 20, 350, 'Run speed');
  number(rules.jumpSpeed, 60, 500, 'Jump speed');
  number(rules.gravity, 100, 1500, 'Gravity');
  return { level, rules };
}

export async function applyGoal(engine, files, { goal, key, sampleDiff, signal }) {
  const options = { apiKey: key, baseUrl: 'https://nano-gpt.com/api/v1', model: 'xiaomi/mimo-v2.6-flash', signal };
  const diff = sampleDiff ?? await engine.generateDiff(engine.buildEnvironment(files), goal, {
    ...options,
    prepend: 'Edit only level.json and rules.json. Keep their schema. The canvas is 480 by 240. ' +
      'Platform travel is horizontal oscillation amplitude in pixels, patrol enables enemies. ' +
      'Keep platforms within the canvas through their whole motion. Preserve a playable route from spawn to beacon.',
  });
  if (!diff || diff.length > 64000) throw new Error('Patchling returned an empty or oversized diff.');
  const patches = engine.parseDiffPerFile(diff);
  if (!patches.length || patches.some(([path]) => !paths.includes(path))) {
    throw new Error('Expected a diff for level.json or rules.json.');
  }
  // A recorded example must always take the deterministic apply path.
  if (sampleDiff !== undefined) options.callLlmForApply = () => { throw new Error('The sample requires the starting files.'); };
  const updated = await engine.smartapply(diff, { ...files }, options);
  const project = readProject(updated);
  if (paths.every(path => updated[path] === files[path])) throw new Error('The diff made no changes.');
  return { files: updated, project, diff };
}
