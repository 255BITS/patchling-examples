import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

function harness(page, extra = {}) {
  const html = readFileSync(new URL('../' + page + '.html', import.meta.url), 'utf8');
  const nodes = new Map(), events = new Map(), requests = [];
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, { style: {}, classList: { add() {}, remove() {} }, replaceChildren() {}, focus() {},
      addEventListener(type, fn) { this['on' + type] = fn; } });
    return nodes.get(id);
  };
  const context = { $, addEventListener: (type, fn) => events.set(type, fn),
    navigator: {mediaDevices: {getUserMedia() {
      const request = Promise.withResolvers();
      requests.push(request);
      return request.promise;
    }}}, updateGo() {}, startRun() {}, stopRun() {}, looksMsg() {}, ...extra };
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
  assert.match(h.$('cameraStatus').textContent, /playback failed/);
});

test('Picture Me opens a preview without capturing. Cancel releases an active or late camera', async () => {
  for (const late of [false, true]) {
    const h = harness('pictureme', { document: { createElement: () => ({ play: async () => {} }) } });
    const preview = h.$('camBtn').onclick();
    const media = stream();
    if (late) h.$('cancelCamera').onclick();
    h.requests[0].resolve(media);
    await preview;
    if (!late) {
      assert.equal(h.$('capture').hidden, false);
      assert.equal(media.track.stops, 0);
      h.$('cancelCamera').onclick();
    }
    assert.equal(h.$('preview').src, undefined);
    assert.equal(h.$('cameraPreview').hidden, true);
    assert.equal(media.track.stops, 1);
  }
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

function photoRequests() {
  const html = readFileSync(new URL('../pictureme.html', import.meta.url), 'utf8');
  const crop = Promise.withResolvers(), fusion = Promise.withResolvers(), writing = Promise.withResolvers();
  const state = { requests: 0, crops: 0, key: 'account', photoDataUrl: 'first photo', photoRevision: 1, fuseCount: 1 };
  const controls = { grid: { appendChild() {} }, errmsg: {}, stop: {}, runStatus: {}, zoom: {}, imgSize: { value: 'portrait' } };
  const context = {
    ...state, AbortController, document: { querySelectorAll: () => [] }, loadingPhoto: false, cancelCapture: null,
    getKey: () => state.key, $: id => controls[id], updateGo() {}, tile: () => ({}),
    chipStyles: () => [{}, {}], activeStyles: () => [{}], customText: () => '', stats: {}, paintMeter() {},
    imgModel: () => 'image', fuseModel: () => 'text', pickSize: () => ({ size: 'auto', aspect: 1 }),
    cropToAspect: () => { state.crops++; return crop.promise; },
    synthFusion: (_styles, _model, signal) => { writing.resolve(signal); return fusion.promise; },
    renderInto: () => { state.requests++; },
  };
  const code = [
    html.slice(html.indexOf('async function prep()'), html.indexOf('function showPhoto(')),
    html.slice(html.indexOf('let running = false;'), html.indexOf('// ---------- FUSE:')),
    html.slice(html.indexOf('function runFuse()'), html.indexOf('$("go").onclick = run;')),
    '({run, runFuse, running: () => running})',
  ].join('\n');
  const api = runInNewContext(code, context);
  return { api, state, context, controls, crop, fusion, writing };
}

test('Picture Me reserves the run before cropping, then skips a removed photo', async () => {
  const h = photoRequests();
  const first = h.api.run(), duplicate = h.api.run();
  assert.equal(h.state.crops, 1);
  h.context.photoRevision++;
  h.context.photoDataUrl = null;
  h.crop.resolve('crop');
  await Promise.all([first, duplicate]);
  assert.equal(h.state.requests, 0);
  assert.equal(h.api.running(), false);
  assert.equal(h.controls.errmsg.textContent, '');
});

test('Picture Me never sends a photo when the fusion writer fails or the user presses Stop', async () => {
  for (const cancelled of [false, true]) {
    const h = photoRequests();
    h.crop.resolve('crop');
    const pending = h.api.runFuse();
    const signal = await h.writing.promise;
    if (cancelled) h.controls.stop.onclick();
    h.fusion.reject(new Error('rejected'));
    await pending;
    assert.equal(signal.aborted, cancelled);
    assert.equal(h.state.requests, 0);
    assert.equal(h.api.running(), false);
    if (!cancelled) assert.match(h.controls.errmsg.textContent, /No photo sent/);
  }
});

test('Picture Me preserves an empty selection and the exact remaining look after deleting its namesake', () => {
  const html = readFileSync(new URL('../pictureme.html', import.meta.url), 'utf8');
  const { readPalette } = runInNewContext([
    html.slice(html.indexOf('const slug ='), html.indexOf('// ---- persistence')),
    html.slice(html.indexOf('function readPalette('), html.indexOf('function setPalette(')),
    '({ readPalette })',
  ].join('\n'));
  const looks = [{name: 'Ink', prompt: 'thick'}, {name: 'Ink', prompt: 'thin'}];
  const first = readPalette({looks, sel: []});
  assert.equal(first.selected.size, 0);
  const remaining = readPalette({looks: first.looks.slice(1), sel: ['ink-2']});
  assert.deepEqual([...remaining.selected], ['ink-2']);
  assert.equal(remaining.looks[0].prompt, 'thin');
  assert.throws(() => readPalette({looks, sel: 'ink'}));
});

test('Picture Me never sends a photo after the account or selection changes during fusion', async () => {
  for (const change of ['account', 'photo', 'unchanged']) {
    const h = photoRequests();
    h.crop.resolve('crop');
    const pending = h.api.runFuse();
    await h.writing.promise;
    h.context.fuseCount = 3;
    if (change === 'account') h.state.key = 'replacement';
    if (change === 'photo') h.context.photoRevision++;
    h.fusion.resolve({ name: 'joined styles' });
    await pending;
    assert.equal(h.state.requests, change === 'unchanged' ? 1 : 0);
    assert.equal(h.api.running(), false);
    assert.equal(h.controls.errmsg.textContent, '');
  }
});
