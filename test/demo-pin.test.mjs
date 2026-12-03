import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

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
        assert.equal(pkg, 'patchling@0.3.2', `${file} must use the published demo pin (found ${pkg})`);
      }
    }
  }
});
