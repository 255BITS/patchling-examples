// The browser demo. Patchling rewrites this file for each direction.

const RENDER_SIZE = 192;
const STRIP_TILE = 32;
const TRANSITION_MS = 650;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function colorForLight(t, lightmapOnly) {
  const x = clamp01(t);
  if (lightmapOnly) {
    const g = Math.round(x * 255);
    return [g, g, g];
  }
  // Warm night-scene campfire ramp: deep indigo night -> ember red -> orange -> gold -> cream
  if (x < 0.22) {
    const k = x / 0.22;
    return [
      Math.round(4 + k * 56),
      Math.round(6 + k * 16),
      Math.round(14 + k * 6),
    ];
  }
  if (x < 0.5) {
    const k = (x - 0.22) / 0.28;
    return [
      Math.round(60 + k * 165),
      Math.round(22 + k * 68),
      Math.round(20 - k * 8),
    ];
  }
  if (x < 0.8) {
    const k = (x - 0.5) / 0.3;
    return [
      Math.round(225 + k * 30),
      Math.round(90 + k * 115),
      Math.round(12 + k * 64),
    ];
  }
  const k = (x - 0.8) / 0.2;
  return [
    255,
    Math.round(205 + k * 46),
    Math.round(76 + k * 144),
  ];
}

function measureLabel(name) {
  if (name === 'glow') return 'Glow';
  if (name === 'flicker') return 'Flicker';
  if (name === 'lean') return 'Lean';
  return name;
}

function formatValue(v) {
  if (v < 0.01) return v.toFixed(4);
  if (v < 0.1) return v.toFixed(3);
  return v.toFixed(2);
}

export default async function demo({ gan, root }) {
  root.replaceChildren();

  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Stage (left on desktop, top on mobile)
  const stage = document.createElement('section');
  stage.className = 'cf-stage';

  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'cf-canvas-wrap';

  const canvas = document.createElement('canvas');
  canvas.className = 'cf-canvas';
  canvas.width = RENDER_SIZE;
  canvas.height = RENDER_SIZE;
  canvas.setAttribute('aria-label', 'Looping campfire light pool');
  canvasWrap.append(canvas);

  const loopbar = document.createElement('div');
  loopbar.className = 'cf-loopbar';
  const frameText = document.createElement('span');
  frameText.textContent = `Frame 1 / ${gan.channels}`;
  const track = document.createElement('div');
  track.className = 'cf-track';
  const progress = document.createElement('div');
  progress.className = 'cf-progress';
  track.append(progress);
  loopbar.append(frameText, track);

  const stripWrap = document.createElement('div');
  stripWrap.className = 'cf-strip-wrap';
  const stripCanvas = document.createElement('canvas');
  stripCanvas.className = 'cf-strip';
  stripCanvas.width = STRIP_TILE * gan.channels;
  stripCanvas.height = STRIP_TILE;
  stripCanvas.setAttribute('aria-label', 'All frames in the campfire flicker loop');
  const stripCursor = document.createElement('div');
  stripCursor.className = 'cf-strip-cursor';
  stripCursor.style.width = `${100 / gan.channels}%`;
  stripWrap.append(stripCanvas, stripCursor);

  stage.append(canvasWrap, loopbar, stripWrap);

  // Control panel (right on desktop, bottom on mobile)
  const panel = document.createElement('aside');
  panel.className = 'cf-panel';

  const query = {};
  const sliders = new Map();
  let skip = 0;
  let lightmapOnly = false;
  let speed = reducedMotion ? 0.45 : 1.0;

  const valueDisplays = new Map();

  function makeSlider({ id, label, min, max, step, value, format, onInput }) {
    const field = document.createElement('label');
    field.className = 'cf-field';
    field.htmlFor = id;

    const row = document.createElement('div');
    row.className = 'cf-row';

    const title = document.createElement('span');
    title.className = 'cf-label';
    title.textContent = label;

    const val = document.createElement('span');
    val.className = 'cf-value';
    val.textContent = format(value);

    row.append(title, val);

    const input = document.createElement('input');
    input.id = id;
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.oninput = () => {
      const num = Number(input.value);
      val.textContent = format(num);
      onInput(num);
    };

    field.append(row, input);
    panel.append(field);
    return { input, val };
  }

  for (const m of gan.measures) {
    query[m.name] = 0.5;
    const { input, val } = makeSlider({
      id: `cf-${m.name}`,
      label: measureLabel(m.name),
      min: 0,
      max: 1,
      step: 0.01,
      value: 0.5,
      format: () => '',
      onInput: (p) => {
        query[m.name] = p;
        skip = 0;
        scheduleUpdate();
      },
    });
    sliders.set(m.name, input);
    valueDisplays.set(m.name, val);
  }

  makeSlider({
    id: 'cf-speed',
    label: 'Speed',
    min: 0.2,
    max: 2.0,
    step: 0.05,
    value: speed,
    format: (v) => `${v.toFixed(2)}×`,
    onInput: (v) => {
      speed = v;
    },
  });

  const toggleLabel = document.createElement('label');
  toggleLabel.className = 'cf-toggle';
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.onchange = () => {
    lightmapOnly = toggle.checked;
    drawStrip();
  };
  toggleLabel.append(toggle, 'Lightmap only (grayscale)');
  panel.append(toggleLabel);

  const actions = document.createElement('div');
  actions.className = 'cf-actions';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.textContent = 'Another match';
  nextBtn.onclick = () => {
    skip = (skip + 1) % 32;
    scheduleUpdate();
  };

  const randBtn = document.createElement('button');
  randBtn.type = 'button';
  randBtn.textContent = 'Random fire';
  randBtn.onclick = () => {
    skip = 0;
    for (const m of gan.measures) {
      const p = Math.random();
      query[m.name] = p;
      sliders.get(m.name).value = p.toFixed(2);
    }
    scheduleUpdate();
  };

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'cf-primary';
  exportBtn.textContent = 'Download sprite sheet (PNG)';
  exportBtn.onclick = () => {
    const sheetSize = 64;
    const off = document.createElement('canvas');
    off.width = sheetSize * gan.channels;
    off.height = sheetSize;
    const octx = off.getContext('2d');
    const img = octx.createImageData(off.width, off.height);
    const active = currentClip;
    for (let f = 0; f < gan.channels; f++) {
      for (let y = 0; y < sheetSize; y++) {
        const sy = (y / (sheetSize - 1)) * (gan.height - 1);
        for (let x = 0; x < sheetSize; x++) {
          const sx = (x / (sheetSize - 1)) * (gan.width - 1);
          const light = (active(f, sy, sx) + 1) * 0.5;
          const [r, g, b] = colorForLight(light, lightmapOnly);
          const i = (y * off.width + f * sheetSize + x) * 4;
          img.data[i] = r;
          img.data[i + 1] = g;
          img.data[i + 2] = b;
          img.data[i + 3] = 255;
        }
      }
    }
    octx.putImageData(img, 0, 0);
    const link = document.createElement('a');
    link.download = lightmapOnly ? 'campfire-lightmap-sheet.png' : 'campfire-flicker-sheet.png';
    link.href = off.toDataURL('image/png');
    link.click();
  };

  actions.append(nextBtn, randBtn, exportBtn);
  panel.append(actions);

  root.append(stage, panel);

  function updateMeasureReadouts(particleIndex) {
    for (const m of gan.measures) {
      const el = valueDisplays.get(m.name);
      if (el) el.textContent = formatValue(m.values[particleIndex]);
    }
  }

  const stripCtx = stripCanvas.getContext('2d');
  const stripImg = stripCtx.createImageData(stripCanvas.width, stripCanvas.height);

  function drawStrip() {
    const active = currentClip;
    const sData = stripImg.data;
    const w = stripCanvas.width;
    for (let f = 0; f < gan.channels; f++) {
      for (let y = 0; y < STRIP_TILE; y++) {
        const sy = (y / (STRIP_TILE - 1)) * (gan.height - 1);
        for (let x = 0; x < STRIP_TILE; x++) {
          const sx = (x / (STRIP_TILE - 1)) * (gan.width - 1);
          const [r, g, b] = colorForLight((active(f, sy, sx) + 1) * 0.5, lightmapOnly);
          const i = (y * w + f * STRIP_TILE + x) * 4;
          sData[i] = r;
          sData[i + 1] = g;
          sData[i + 2] = b;
          sData[i + 3] = 255;
        }
      }
    }
    stripCtx.putImageData(stripImg, 0, 0);
  }

  // Generate initial sample
  let initialIndex = gan.find(query, skip);
  updateMeasureReadouts(initialIndex);
  let currentClip = gan.field(await gan.generate(gan.latent(initialIndex)));
  drawStrip();
  let prevClip = currentClip;
  let fadeStart = -Infinity;
  let requestToken = 0;
  let timer = null;

  async function applyQuery() {
    const token = ++requestToken;
    const idx = gan.find(query, skip);
    updateMeasureReadouts(idx);
    const sample = await gan.generate(gan.latent(idx));
    if (token !== requestToken) return;
    prevClip = currentClip;
    currentClip = gan.field(sample);
    fadeStart = performance.now();
    drawStrip();
  }

  function scheduleUpdate() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(applyQuery, 60);
  }

  const paint = canvas.getContext('2d');
  const image = paint.createImageData(RENDER_SIZE, RENDER_SIZE);
  const data = image.data;
  const scaleY = (gan.height - 1) / (RENDER_SIZE - 1);
  const scaleX = (gan.width - 1) / (RENDER_SIZE - 1);

  let phase = 0;
  let lastTime = performance.now();

  requestAnimationFrame(function draw(now) {
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    phase = (phase + dt * 4.2 * speed) % gan.channels;
    const rawBlend = clamp01((now - fadeStart) / TRANSITION_MS);
    const blend = rawBlend * rawBlend * (3 - 2 * rawBlend);
    const blending = blend < 1 && prevClip !== currentClip;

    for (let y = 0, i = 0; y < RENDER_SIZE; y++) {
      const sy = y * scaleY;
      for (let x = 0; x < RENDER_SIZE; x++, i += 4) {
        const sx = x * scaleX;
        let v = currentClip(phase, sy, sx);
        if (blending) {
          v = prevClip(phase, sy, sx) * (1 - blend) + v * blend;
        }
        const [r, g, b] = colorForLight((v + 1) * 0.5, lightmapOnly);
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }

    paint.putImageData(image, 0, 0);

    const frameNum = Math.floor(phase) + 1;
    const frameIndex = Math.floor(phase);
    frameText.textContent = `Frame ${frameNum} / ${gan.channels}`;
    progress.style.width = `${(phase / gan.channels) * 100}%`;
    stripCursor.style.left = `${(frameIndex / gan.channels) * 100}%`;

    requestAnimationFrame(draw);
  });
}
