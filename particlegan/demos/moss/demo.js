// The browser demo. Patchling rewrites this file for each direction.
export default async function demo({ gan, root }) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const measureMap = Object.fromEntries(gan.measures.map((m) => [m.name, m]));
  const measureNames = gan.measures.map((m) => m.name);

  // Stage canvas (full viewport tiled dungeon floor or single tile inspector)
  const stage = document.createElement('canvas');
  stage.className = 'stage';
  stage.setAttribute('aria-label', 'Generated mossy stone floor tile preview');

  // Offscreen 32x32 canvas holding the latest generated tile
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = gan.width;
  tileCanvas.height = gan.height;
  const tileCtx = tileCanvas.getContext('2d');
  const tileImage = tileCtx.createImageData(gan.width, gan.height);

  // Offscreen pre-scaled tile canvas so pattern fill runs at 1:1 scale
  const scaledTileCanvas = document.createElement('canvas');
  const scaledTileCtx = scaledTileCanvas.getContext('2d');

  // Lightweight CSS torchlight + dungeon depth vignette overlay
  const torchEl = document.createElement('div');
  torchEl.className = 'torch';
  torchEl.setAttribute('aria-hidden', 'true');
  torchEl.style.setProperty('--lx', '50%');
  torchEl.style.setProperty('--ly', '42%');
  torchEl.style.setProperty('--torch-alpha', '0.18');

  // Controls dock
  const dock = document.createElement('section');
  dock.className = 'dock';
  dock.setAttribute('aria-label', 'Floor tile controls');

  const slidersWrap = document.createElement('div');
  slidersWrap.className = 'sliders';

  const targets = {
    moss: 0.48,
    brightness: 0.46,
    seams: 0.42,
  };

  const sliderUI = {};
  for (const name of measureNames) {
    if (!(name in targets)) targets[name] = 0.5;
    const m = measureMap[name];
    const label = document.createElement('label');
    label.className = 'control';

    const head = document.createElement('span');
    head.className = 'control-head';
    const title = document.createElement('span');
    title.textContent = name.charAt(0).toUpperCase() + name.slice(1);
    const val = document.createElement('span');
    val.className = 'control-val';

    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '1';
    input.step = '0.01';
    input.value = String(targets[name]);

    const fmtVal = (p) => {
      const v = m.min + p * (m.max - m.min);
      return v.toFixed(3);
    };
    val.textContent = fmtVal(targets[name]);

    head.append(title, val);
    label.append(head, input);
    slidersWrap.append(label);
    sliderUI[name] = { input, val, fmtVal };
  }

  const actions = document.createElement('div');
  actions.className = 'actions';

  const leftBtns = document.createElement('div');
  leftBtns.className = 'btn-group';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.textContent = 'Next match';

  const randomBtn = document.createElement('button');
  randomBtn.type = 'button';
  randomBtn.textContent = 'Random tile';

  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.textContent = 'View: Floor';

  leftBtns.append(nextBtn, randomBtn, viewBtn);

  const rightBtns = document.createElement('div');
  rightBtns.className = 'btn-group';

  const saveTileBtn = document.createElement('button');
  saveTileBtn.type = 'button';
  saveTileBtn.className = 'primary';
  saveTileBtn.textContent = 'Save tile PNG';

  const saveSheetBtn = document.createElement('button');
  saveSheetBtn.type = 'button';
  saveSheetBtn.textContent = 'Save 4×4 PNG';

  rightBtns.append(saveTileBtn, saveSheetBtn);
  actions.append(leftBtns, rightBtns);
  dock.append(slidersWrap, actions);
  root.append(stage, torchEl, dock);

  // State
  let viewMode = 'floor'; // 'floor' | 'tile'
  let skip = 0;
  let currentIdx = gan.find(targets, skip);
  let currentCode = gan.latent(currentIdx);
  let fromCode = currentCode;
  let toCode = currentCode;
  let transitionStart = 0;
  const transitionMs = reducedMotion ? 1600 : 850;
  let animatingBlend = false;
  let generating = false;
  let needsFinalFrame = false;

  let tilePattern = null;
  let patternSize = 0;
  let currentTileSize = 128;

  const pointer = { x: 0.5, y: 0.42, active: false };

  function rebuildPattern(ctx) {
    if (scaledTileCanvas.width !== currentTileSize || scaledTileCanvas.height !== currentTileSize) {
      scaledTileCanvas.width = currentTileSize;
      scaledTileCanvas.height = currentTileSize;
    }
    scaledTileCtx.imageSmoothingEnabled = false;
    scaledTileCtx.clearRect(0, 0, currentTileSize, currentTileSize);
    scaledTileCtx.drawImage(tileCanvas, 0, 0, currentTileSize, currentTileSize);
    tilePattern = ctx.createPattern(scaledTileCanvas, 'repeat');
    patternSize = currentTileSize;
  }

  function writeSampleToTile(sample) {
    const h = gan.height;
    const w = gan.width;
    const plane = h * w;
    const data = tileImage.data;
    for (let y = 0, i = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4, p++) {
        const r = Math.max(0, Math.min(255, Math.round((sample[p] + 1) * 127.5)));
        const g = Math.max(0, Math.min(255, Math.round((sample[plane + p] + 1) * 127.5)));
        const b = Math.max(0, Math.min(255, Math.round((sample[2 * plane + p] + 1) * 127.5)));
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
    tileCtx.putImageData(tileImage, 0, 0);
    tilePattern = null;
  }

  function startTransitionTo(idx) {
    currentIdx = idx;
    fromCode = currentCode;
    toCode = gan.latent(idx);
    transitionStart = performance.now();
    animatingBlend = true;
    needsFinalFrame = true;
    stepBlend(transitionStart);
  }

  async function stepBlend(now) {
    if (generating || (!animatingBlend && !needsFinalFrame)) return;
    generating = true;
    const rawT = Math.min(1, (now - transitionStart) / transitionMs);
    const easedT = rawT * rawT * (3 - 2 * rawT);
    const code = rawT >= 1 ? toCode : gan.mix(fromCode, toCode, easedT);
    try {
      const sample = await gan.generate(code);
      currentCode = code;
      writeSampleToTile(sample);
    } finally {
      generating = false;
    }
    if (rawT >= 1) {
      animatingBlend = false;
      needsFinalFrame = false;
    }
  }

  function syncReadouts(idx) {
    for (const name of measureNames) {
      const m = measureMap[name];
      const p = m.percentiles ? m.percentiles[idx] : targets[name];
      const v = m.values ? m.values[idx] : m.min + p * (m.max - m.min);
      sliderUI[name].val.textContent = v.toFixed(3);
    }
  }

  for (const name of measureNames) {
    const { input, val, fmtVal } = sliderUI[name];
    input.addEventListener('input', () => {
      const p = Number(input.value);
      targets[name] = p;
      val.textContent = fmtVal(p);
      skip = 0;
      const idx = gan.find(targets, skip);
      if (idx !== currentIdx) startTransitionTo(idx);
    });
  }

  nextBtn.addEventListener('click', () => {
    skip = (skip + 1) % 32;
    const idx = gan.find(targets, skip);
    syncReadouts(idx);
    startTransitionTo(idx);
  });

  randomBtn.addEventListener('click', () => {
    const idx = Math.floor(Math.random() * gan.count);
    for (const name of measureNames) {
      const m = measureMap[name];
      if (m.percentiles) {
        targets[name] = m.percentiles[idx];
        sliderUI[name].input.value = String(targets[name]);
      }
    }
    syncReadouts(idx);
    startTransitionTo(idx);
  });

  viewBtn.addEventListener('click', () => {
    viewMode = viewMode === 'floor' ? 'tile' : 'floor';
    viewBtn.textContent = viewMode === 'floor' ? 'View: Floor' : 'View: Tile';
  });

  function downloadCanvas(canvasEl, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvasEl.toDataURL('image/png');
    link.click();
  }

  saveTileBtn.addEventListener('click', () => {
    downloadCanvas(tileCanvas, `mossy-stone-tile-${currentIdx}.png`);
  });

  saveSheetBtn.addEventListener('click', () => {
    const sheet = document.createElement('canvas');
    sheet.width = gan.width * 4;
    sheet.height = gan.height * 4;
    const sctx = sheet.getContext('2d');
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        sctx.drawImage(tileCanvas, c * gan.width, r * gan.height);
      }
    }
    downloadCanvas(sheet, `mossy-stone-sheet-4x4-${currentIdx}.png`);
  });

  stage.addEventListener('pointermove', (e) => {
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      pointer.x = (e.clientX - rect.left) / rect.width;
      pointer.y = (e.clientY - rect.top) / rect.height;
      pointer.active = true;
    }
  });

  stage.addEventListener('pointerleave', () => {
    pointer.active = false;
  });

  // Generate initial tile before first paint
  writeSampleToTile(await gan.generate(currentCode));
  syncReadouts(currentIdx);

  const ctx = stage.getContext('2d');
  let cssW = 0;
  let cssH = 0;

  function resize() {
    const rect = root.getBoundingClientRect();
    const dpr = 1;
    cssW = Math.max(1, Math.floor(rect.width));
    cssH = Math.max(1, Math.floor(rect.height));
    const rawScale = Math.min(cssW, cssH) / (4.6 * gan.width);
    const intScale = Math.max(3, Math.min(5, Math.round(rawScale)));
    currentTileSize = gan.width * intScale;
    stage.width = Math.floor(cssW * dpr);
    stage.height = Math.floor(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize);

  const motionSpeed = reducedMotion ? 0.25 : 1.0;
  const minFrameMs = 33;
  let lastFrameTime = 0;
  let lastTorchTime = 0;

  requestAnimationFrame(function draw(now) {
    requestAnimationFrame(draw);
    if (now - lastFrameTime < minFrameMs) return;
    lastFrameTime = now;

    if (animatingBlend || needsFinalFrame) {
      stepBlend(now);
    }

    ctx.fillStyle = '#0c0f0c';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.imageSmoothingEnabled = false;

    const t = now * 0.001 * motionSpeed;

    if (viewMode === 'floor') {
      if (!tilePattern || patternSize !== currentTileSize) {
        rebuildPattern(ctx);
      }
      const tileSize = currentTileSize;
      const driftX = Math.round((t * 8) % tileSize);
      const driftY = Math.round((t * 3) % tileSize);
      ctx.save();
      ctx.translate(-driftX, -driftY);
      ctx.fillStyle = tilePattern;
      ctx.fillRect(0, 0, cssW + tileSize, cssH + tileSize);
      ctx.restore();
    } else {
      const dockReserve = cssW < 680 ? 220 : 140;
      const availH = Math.max(160, cssH - dockReserve);
      const size = Math.max(128, Math.floor(Math.min(cssW * 0.72, availH * 0.78)));
      const x = Math.floor((cssW - size) * 0.5);
      const y = Math.floor((availH - size) * 0.5 + 16);

      // Subtle shadow frame behind single tile
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(x + 8, y + 10, size, size);
      ctx.drawImage(tileCanvas, x, y, size, size);
      ctx.strokeStyle = 'rgba(186, 214, 168, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, size + 2, size + 2);
    }

    // Update drifting torchlight gently so CSS gradient repaints stay rare
    if (now - lastTorchTime > 120) {
      lastTorchTime = now;
      const lxPct = (pointer.active ? pointer.x : 0.5 + 0.08 * Math.sin(t * 0.7)) * 100;
      const lyPct = (pointer.active ? pointer.y : 0.4 + 0.06 * Math.cos(t * 0.55)) * 100;
      const flicker = 0.15 + 0.04 * Math.sin(t * 5.2) * Math.cos(t * 3.1);
      torchEl.style.setProperty('--lx', `${lxPct.toFixed(1)}%`);
      torchEl.style.setProperty('--ly', `${lyPct.toFixed(1)}%`);
      torchEl.style.setProperty('--torch-alpha', flicker.toFixed(3));
    }
  });
}
