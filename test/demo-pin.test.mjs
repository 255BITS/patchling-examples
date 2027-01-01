import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const browserVersion = '0.3.6';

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
  for (const demo of ['patch-rescue', 'static-site', 'make-game']) {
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
