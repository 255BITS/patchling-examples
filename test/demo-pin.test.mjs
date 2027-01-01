import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const browserVersion = '0.3.7';
const pgliteVersion = '0.6.4';

test('browser demos use the pinned esm.sh release of Patchling', () => {
  const files = globSync('**/*.{html,js,mjs}', {
    cwd: root,
    exclude: ['**/node_modules/**', 'test/**'],
  });
  const cdnPackage = /\/\/esm\.sh\/(?:v\d+\/)?\*?([^/"'`?#\s<>()]+)/gi;
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8');
    for (const [, pkg] of source.matchAll(cdnPackage)) {
      if (pkg === 'patchling' || pkg.startsWith('patchling@')) {
        assert.equal(pkg, `patchling@${browserVersion}`, `${file} must use the published demo pin (found ${pkg})`);
      }
    }
  }
});

test('gallery versions match the browser imports, locked demos, notebook and CI', () => {
  const gallery = read('gallery.html');
  assert.ok(gallery.includes(`https://www.npmjs.com/package/patchling/v/${browserVersion}">Patchling JS ${browserVersion}</a>`));
  for (const demo of ['patch-rescue', 'static-site', 'safe-migration', 'row-guard', 'make-game']) {
    const pkg = JSON.parse(read(`${demo}/package.json`));
    const lock = JSON.parse(read(`${demo}/package-lock.json`));
    assert.equal(pkg.dependencies?.patchling ?? pkg.devDependencies?.patchling, browserVersion);
    assert.equal(lock.packages['node_modules/patchling'].version, browserVersion);
  }
  const install = JSON.parse(read('notebooks/catalog.ipynb')).cells.find(cell => cell.id === 'install');
  const [, pythonVersion] = install.source.join('').match(/patchling==(\d+\.\d+\.\d+)\b/);
  assert.ok(gallery.includes(`https://pypi.org/project/patchling/${pythonVersion}/">Patchling for Python ${pythonVersion}</a>`));
  assert.ok(read('.github/workflows/demo-pin.yml').split('\n').some(line => line.endsWith(`pip install patchling==${pythonVersion}`)));
});

test('the database pages load the PGlite release that their own tests run', () => {
  for (const demo of ['safe-migration', 'row-guard']) {
    const loaded = [...read(`${demo}/worker.mjs`).matchAll(/https:[^'"]*?\/@electric-sql\/pglite([^/'"]*)/g)].map(([, version]) => version);
    assert.deepEqual(loaded, [`@${pgliteVersion}`], `${demo}/worker.mjs`);
    assert.equal(JSON.parse(read(`${demo}/package.json`)).devDependencies['@electric-sql/pglite'], pgliteVersion);
    assert.equal(JSON.parse(read(`${demo}/package-lock.json`)).packages['node_modules/@electric-sql/pglite'].version, pgliteVersion);
  }
});
