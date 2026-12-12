import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { gzipSync, gunzipSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('project-share.js');
const limit = 512 * 1024;
const id = 'a'.repeat(32), revision = 'b'.repeat(40);
const gistURL = 'https://gist.github.com/author/' + id;
const filename = 'patchling-project.json';
const json = (demo, files) => JSON.stringify({ version: 1, demo, files });
const compressed = text => '#project=v1.gz.' + gzipSync(text).toString('base64url');
const clone = value => JSON.parse(JSON.stringify(value));

function harness(demo, options = {}) {
  const location = new URL('https://user:password@example.test/studio/' + demo + '.html?code=private#old');
  return runInNewContext(source + '\nProjectShare', {
    location, window: { addEventListener() {} }, atob, btoa, CompressionStream, DecompressionStream, Blob, Response, AbortSignal,
    TextEncoder, TextDecoder, fetch: () => assert.fail('unexpected network request'), ...options,
  });
}

test('opening a second snapshot protects in-progress work and cancellation restores the address', () => {
  let navigate, accepted = false, dirty = true, reloads = 0, restored;
  const api = harness('comic', {
    location: { hash: '#project=v1.gz.second', reload() { reloads++; } },
    window: { addEventListener(_, fn) { navigate = fn; }, confirm: () => accepted },
    history: { replaceState(_, __, href) { restored = href; } },
    document: { getElementById: () => ({}) }, URL,
  });
  api.bind('comic', () => ({}), () => null, () => dirty);
  const oldURL = 'https://example.test/comic.html#project=v1.gz.original';
  navigate({ oldURL });
  assert.equal(restored, oldURL);
  assert.equal(reloads, 0);
  accepted = true;
  navigate({ oldURL });
  dirty = accepted = false;
  navigate({ oldURL });
  assert.equal(reloads, 2);
});

for (const demo of ['overlay', 'object3d', 'comic']) {
  test(demo + ' files round-trip with edits, additions, deletions and no external requests', async () => {
    const api = harness(demo);
    const names = JSON.parse(read(demo + '/manifest.json')).files;
    const files = Object.fromEntries(names.map(path => [path, read(demo + '/' + path)]));
    delete files[names[1]];
    files[names[0]] += '\r\n🌱 edited';
    files['new folder/é.txt'] = '\n\0<strong>&</strong>\r\n';
    files['empty.txt'] = '';
    const { url } = await api.prepare(demo, files, 'unused-login-secret');
    assert.ok(url.length <= 8192);
    assert.ok(url.startsWith('https://example.test/studio/' + demo + '.html#project=v1.gz.'));
    const hash = new URL(url).hash;
    const payload = gunzipSync(Buffer.from(hash.split('.').at(-1), 'base64url')).toString();
    assert.deepEqual(JSON.parse(payload), { version: 1, demo, files });
    assert.deepEqual(clone(await api.restore(demo, hash)), files);
    await assert.rejects(api.restore('wrong-demo', hash), /another demo/);
    assert.deepEqual(clone(await api.restore(demo, (new URL((await api.prepare(demo, {})).url)).hash)), {});
  });
}

test('serialized UTF-8 limit is inclusive; compressed and unicode inputs cannot evade it', async () => {
  const demo = 'overlay', api = harness(demo);
  const capacity = limit - Buffer.byteLength(json(demo, { x: '' }));
  const files = { x: 'x'.repeat(capacity) };
  const { url } = await api.prepare(demo, files);
  assert.equal((await api.restore(demo, new URL(url).hash)).x.length, capacity);
  files.x += 'x';
  await assert.rejects(api.prepare(demo, files), /512 KiB/);
  await assert.rejects(api.restore(demo, compressed(json(demo, files))), /size limit/);
  await assert.rejects(api.prepare(demo, { x: '🌱'.repeat(limit / 4) }), /512 KiB/);
  await assert.rejects(api.restore(demo, '#project=v1.gz.' + 'a'.repeat(8192)), /Invalid project link/);
});

test('invalid hashes, encodings and unsafe file maps are rejected before use', async () => {
  const demo = 'comic', api = harness(demo);
  assert.equal(await api.restore(demo, '#section'), null);
  for (const hash of ['#project=v2.gz.AA', '#project=v1.gz.BAD!', '#project=v1.gz.AAA',
    compressed('not JSON'), compressed(json(demo, ['file'])),
    compressed(json(demo, { 'a.txt': null })), compressed(json(demo, { '../x': '' })),
    compressed(json(demo, { ['__proto__']: '' })), compressed(json(demo, { 'foo/constructor': '' })),
    compressed(json(demo, { '/absolute': '' })), compressed(json(demo, { ['x'.repeat(513)]: '' }))]) {
    await assert.rejects(api.restore(demo, hash));
  }
  const files = Object.fromEntries(Array.from({ length: 257 }, (_, i) => ['file-' + i, '']));
  await assert.rejects(api.prepare(demo, files), /256 files/);
  await assert.rejects(api.restore(demo, compressed(json(demo, files))), /256 files/);
});

test('known credentials in files are blocked and local file paths are kept out of links', async () => {
  const api = harness('comic', { location: new URL('file:///private/dir/comic.html') });
  await assert.rejects(api.prepare('comic', { notes: 'my test-only token' }, 'test-only token'), /credential/);
  await assert.rejects(api.prepare('comic', { notes: 'ghp_' + 'x'.repeat(36) }), /credential/);
  for (const base of ['file:///private/dir/comic.html', 'http://localhost:8000/comic.html']) {
    const client = harness('comic', { location: new URL(base) });
    const { url } = await client.prepare('comic', { notes: 'clean' });
    assert.ok(url.startsWith('https://255bits.github.io/patchling-examples/comic.html#'));
  }
});

test('oversized link takes the Gist path, verifies the exact snapshot and reads the pinned revision', async () => {
  const calls = [], demo = 'object3d';
  let current, published;
  const api = harness(demo, { fetch: async (url, options) => {
    calls.push(url);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.deepEqual(Object.keys(options.headers), ['Accept']);
    assert.equal(options.body, undefined);
    assert.ok(!options.method || options.method === 'GET');
    const content = url.endsWith('/' + revision) ? published : current;
    return Response.json({ files: { [filename]: { content } }, history: [{ version: revision }] });
  } });
  const files = { 'texture.svg': randomBytes(16000).toString('base64') };
  const snapshot = await api.prepare(demo, files, 'unused-secret');
  assert.deepEqual(clone(snapshot), { json: json(demo, files) });
  assert.equal(calls.length, 0);
  await assert.rejects(api.gistLink(demo, gistURL.replace('gist.github.com', 'example.test'), snapshot.json));
  assert.equal(calls.length, 0);
  current = json(demo, {});
  await assert.rejects(api.gistLink(demo, gistURL, snapshot.json), /differ/);
  current = published = snapshot.json + '\n';
  const link = new URL(await api.gistLink(demo, gistURL, snapshot.json));
  current = json(demo, { changed: 'after sharing' });
  assert.equal(link.hash, '#project=v1.gist.' + id + '.' + revision);
  assert.deepEqual(clone(await api.restore(demo, link.hash)), files);
  assert.deepEqual(calls, ['https://api.github.com/gists/' + id, 'https://api.github.com/gists/' + id,
    'https://api.github.com/gists/' + id + '/' + revision]);
});

test('Gist restoration refuses malformed references, truncation, oversize responses and missing snapshots', async () => {
  const demo = 'overlay', hash = '#project=v1.gist.' + id + '.' + revision;
  const api = harness(demo);
  await assert.rejects(api.restore(demo, hash + '/elsewhere'), /Invalid project link/);
  const content = json(demo, { file: 'ok' });
  for (const response of [
    new Response(null, { status: 404 }),
    Response.json({ files: { [filename]: { content, truncated: true } } }),
    Response.json({ files: {} }), new Response(' '.repeat(limit * 3 + 1)),
    Response.json({ files: { [filename]: { content: json(demo, { x: 'x'.repeat(limit) }) } } }),
  ]) {
    await assert.rejects(harness(demo, { fetch: async () => response }).restore(demo, hash));
  }
});
