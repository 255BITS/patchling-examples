import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

function harness(page, extra = {}) {
  const html = readFileSync(new URL('../' + page + '.html', import.meta.url), 'utf8');
  const nodes = new Map(), events = new Map(), requests = [];
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, { style: {}, classList: { add() {}, remove() {} },
      addEventListener(type, fn) { this['on' + type] = fn; } });
    return nodes.get(id);
  };
  const context = { $, addEventListener: (type, fn) => events.set(type, fn),
    navigator: {mediaDevices: {getUserMedia() {
      const request = Promise.withResolvers();
      requests.push(request);
      return request.promise;
    }}}, updateGo() {}, ...extra };
  const start = html.indexOf(page === 'overlay' ? '// Webcam behind' : '// ---------- photo handling');
  const end = html.indexOf(page === 'overlay' ? '// ---------- export' : '// ---------- run', start);
  assert.ok(start >= 0 && end > start);
  const code = html.slice(start, end);
  const api = runInNewContext(code + (page === 'overlay' ? '\n({})' : '\n({setPhoto,clearPhoto})'), context);
  return { $, events, requests, api };
}

function stream() {
  const track = { stops: 0, stop() { this.stops++; } };
  return { track, getTracks: () => [track] };
}

test('Overlay releases a late camera grant after switching back to checkerboard', async () => {
  const h = harness('overlay');
  const first = h.$('bg-cam').onclick();
  const duplicate = h.$('bg-cam').onclick();
  h.$('bg-checker').onclick();
  const media = stream();
  h.requests[0].resolve(media);
  await first;
  assert.equal(h.requests.length, 1);
  await duplicate;
  assert.equal(media.track.stops, 1);
  assert.equal(h.$('cam').srcObject, null);
  assert.match(h.$('backdrop').className, /checker/);
});

test('Picture Me releases the camera if video playback fails', async () => {
  const h = harness('pictureme', { document: {createElement() { return {play: async () => { throw Error('playback failed'); }}; }} });
  const capture = h.$('camBtn').onclick();
  const media = stream();
  h.requests[0].resolve(media);
  await capture;
  assert.equal(media.track.stops, 1);
  assert.match(h.$('errmsg').textContent, /playback failed/);
});

test('Picture Me keeps the latest upload and releases decoded object URLs', async () => {
  const images = [], released = [];
  const h = harness('pictureme', {
    Image: class {constructor() {images.push(this);} width = 10; height = 10;},
    URL: {createObjectURL: f => f.name, revokeObjectURL: url => released.push(url)},
    document: {createElement() { let drawn; return {getContext: () => ({drawImage: image => {drawn = image;}}), toDataURL: () => drawn.src}; }},
  });
  const old = h.api.setPhoto({type:'image/jpeg', name:'old'});
  const newer = h.api.setPhoto({type:'image/jpeg', name:'new'});
  images[1].onload(); await newer;
  images[0].onload(); await old;
  assert.equal(h.$('preview').src, 'new');
  const pending = h.api.setPhoto({type:'image/jpeg', name:'removed'});
  h.api.clearPhoto();
  images[2].onload(); await pending;
  assert.equal(h.$('preview').src, '');
  assert.deepEqual(released.sort(), ['new', 'old', 'removed']);
});
