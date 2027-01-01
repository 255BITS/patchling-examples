import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export default async function demo({ gan, root }) {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const stage = document.createElement('div');
  stage.className = 'ocean-stage';
  const panel = document.createElement('aside');
  panel.className = 'ocean-panel';
  panel.setAttribute('aria-label', 'Ocean tile controls');
  root.append(stage, panel);

  // Build Three.js scene
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bgColor = new THREE.Color('#092031');
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2('#0c2b40', 0.022);

  const camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.1, 140);
  camera.position.set(18.5, 14.5, 20.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minPolarAngle = 0.18;
  controls.minDistance = 6;
  controls.maxDistance = 42;
  controls.target.set(0, 0, 0);
  controls.update();

  // Lighting suitable for sunlit ocean surface
  const hemiLight = new THREE.HemisphereLight('#a8dcf2', '#0a293d', 1.15);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff0d2', 2.4);
  sunLight.position.set(18, 16, 10);
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight('#4fb6d9', 0.85);
  rimLight.position.set(-14, 7, -14);
  scene.add(rimLight);

  // Subtle dark seabed plane for depth cues
  const seabed = new THREE.Mesh(
    new THREE.CircleGeometry(65, 48),
    new THREE.MeshBasicMaterial({ color: '#061a29' }),
  );
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.y = -2.4;
  scene.add(seabed);

  // Water mesh (72x72 segments = 5,329 vertices, well under 20k budget)
  const gridSegs = 72;
  const worldSize = 18;
  const waterGeo = new THREE.PlaneGeometry(worldSize, worldSize, gridSegs, gridSegs);
  waterGeo.rotateX(-Math.PI / 2);

  const vertCount = waterGeo.attributes.position.count;
  const colorArray = new Float32Array(vertCount * 3);
  waterGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));

  const waterMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    side: THREE.DoubleSide,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  scene.add(waterMesh);

  // Pre-allocated colors for wave shading
  const deepColor = new THREE.Color('#062a40');
  const midColor = new THREE.Color('#0f6b8a');
  const crestColor = new THREE.Color('#39a8bd');
  const foamColor = new THREE.Color('#e3f4f6');
  const tmpColor = new THREE.Color();

  // Subtle tile boundary frame (helps level designers see wrap seams)
  const borderGeo = new THREE.BufferGeometry();
  const borderMat = new THREE.LineBasicMaterial({ color: '#8de2f7', transparent: true, opacity: 0.35 });
  const borderLines = new THREE.LineSegments(borderGeo, borderMat);
  borderLines.position.y = 0.02;
  scene.add(borderLines);

  let tileRepeat = 2;
  function updateTileBorder() {
    const half = worldSize / 2;
    const step = worldSize / tileRepeat;
    const pts = [];
    for (let i = 0; i <= tileRepeat; i++) {
      const p = -half + i * step;
      pts.push(p, -1.25, -half, p, -1.25, half);
      pts.push(-half, -1.25, p, half, -1.25, p);
    }
    borderGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  }
  updateTileBorder();

  // Controls UI
  const measureGroup = document.createElement('div');
  measureGroup.className = 'ocean-group';
  panel.appendChild(measureGroup);

  const measureState = {};
  const valueLabels = {};
  for (const m of gan.measures) {
    measureState[m.name] = 0.5;
    const wrap = document.createElement('label');
    wrap.className = 'ocean-control';

    const head = document.createElement('span');
    head.className = 'ocean-control-head';
    const nameEl = document.createElement('span');
    nameEl.className = 'ocean-control-name';
    nameEl.textContent = m.name[0].toUpperCase() + m.name.slice(1);
    const valEl = document.createElement('span');
    valEl.className = 'ocean-control-value';
    valEl.textContent = '0.000';
    valueLabels[m.name] = valEl;
    head.append(nameEl, valEl);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.01';
    slider.value = '0.5';
    slider.setAttribute('aria-label', nameEl.textContent);
    slider.addEventListener('input', () => {
      measureState[m.name] = Number(slider.value);
      skipIndex = 0;
      scheduleTarget();
    });

    wrap.append(head, slider);
    measureGroup.appendChild(wrap);
  }

  // Playback and tiling group
  const viewGroup = document.createElement('div');
  viewGroup.className = 'ocean-group';

  let loopSpeed = reducedMotion ? 0.35 : 0.85;
  const speedWrap = document.createElement('label');
  speedWrap.className = 'ocean-control';
  const speedHead = document.createElement('span');
  speedHead.className = 'ocean-control-head';
  const speedName = document.createElement('span');
  speedName.className = 'ocean-control-name';
  speedName.textContent = 'Loop speed';
  const speedVal = document.createElement('span');
  speedVal.className = 'ocean-control-value';
  speedVal.textContent = `${loopSpeed.toFixed(2)}x`;
  speedHead.append(speedName, speedVal);
  const speedSlider = document.createElement('input');
  speedSlider.type = 'range';
  speedSlider.min = '0.1';
  speedSlider.max = '2.0';
  speedSlider.step = '0.05';
  speedSlider.value = String(loopSpeed);
  speedSlider.setAttribute('aria-label', 'Loop speed');
  speedSlider.addEventListener('input', () => {
    loopSpeed = Number(speedSlider.value);
    speedVal.textContent = `${loopSpeed.toFixed(2)}x`;
  });
  speedWrap.append(speedHead, speedSlider);

  const tileWrap = document.createElement('div');
  tileWrap.className = 'ocean-control';
  const tileHead = document.createElement('span');
  tileHead.className = 'ocean-control-name';
  tileHead.textContent = 'Tile repeat';
  const tileButtons = document.createElement('div');
  tileButtons.className = 'ocean-tiles';
  const tileBtnEls = [];
  for (const r of [1, 2, 3]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocean-btn';
    btn.textContent = `${r}×${r}`;
    btn.setAttribute('aria-pressed', r === tileRepeat ? 'true' : 'false');
    btn.addEventListener('click', () => {
      tileRepeat = r;
      for (const b of tileBtnEls) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      }
      updateTileBorder();
    });
    tileBtnEls.push(btn);
    tileButtons.appendChild(btn);
  }
  tileWrap.append(tileHead, tileButtons);

  const matchBtn = document.createElement('button');
  matchBtn.type = 'button';
  matchBtn.className = 'ocean-btn';
  matchBtn.textContent = 'Another match';
  matchBtn.addEventListener('click', () => {
    skipIndex = (skipIndex + 1) % 32;
    scheduleTarget();
  });

  viewGroup.append(speedWrap, tileWrap, matchBtn);
  panel.appendChild(viewGroup);

  // Flipbook preview & export group
  const exportGroup = document.createElement('div');
  exportGroup.className = 'ocean-group';

  const previewWrap = document.createElement('div');
  previewWrap.className = 'ocean-tile-preview';
  const previewLabel = document.createElement('p');
  previewLabel.className = 'ocean-caption';
  previewLabel.textContent = `${gan.channels} seamless frames (${gan.width}×${gan.height})`;
  const previewCanvas = document.createElement('canvas');
  previewCanvas.className = 'ocean-preview-canvas';
  previewCanvas.width = gan.width * gan.channels;
  previewCanvas.height = gan.height;
  const previewCtx = previewCanvas.getContext('2d');
  previewWrap.append(previewLabel, previewCanvas);

  const btnRow = document.createElement('div');
  btnRow.className = 'ocean-btn-row';
  const pngBtn = document.createElement('button');
  pngBtn.type = 'button';
  pngBtn.className = 'ocean-btn';
  pngBtn.textContent = 'Export PNG';
  const jsonBtn = document.createElement('button');
  jsonBtn.type = 'button';
  jsonBtn.className = 'ocean-btn';
  jsonBtn.textContent = 'Export JSON';
  btnRow.append(pngBtn, jsonBtn);

  exportGroup.append(previewWrap, btnRow);
  panel.appendChild(exportGroup);

  // Sample state and smooth crossfade between generated fields
  let skipIndex = 0;
  let currentParticle = gan.find(measureState, skipIndex);
  let activeSample = await gan.generate(gan.latent(currentParticle));
  let activeField = gan.field(activeSample);
  let prevField = null;
  let blendStart = 0;
  const blendDuration = 900;
  let genToken = 0;
  let debounceTimer = 0;

  function updateMeasureLabels(particleIndex) {
    for (const m of gan.measures) {
      const val = m.values[particleIndex];
      if (typeof val === 'number') {
        valueLabels[m.name].textContent = val.toFixed(3);
      }
    }
  }

  function renderPreviewStrip(sample) {
    const img = previewCtx.createImageData(previewCanvas.width, previewCanvas.height);
    const frameSize = gan.width * gan.height;
    for (let f = 0; f < gan.channels; f++) {
      const offset = f * frameSize;
      for (let y = 0; y < gan.height; y++) {
        for (let x = 0; x < gan.width; x++) {
          const h = sample[offset + y * gan.width + x];
          const v = Math.max(0, Math.min(255, Math.round((h + 1) * 127.5)));
          const px = f * gan.width + x;
          const idx = (y * previewCanvas.width + px) * 4;
          img.data[idx] = v;
          img.data[idx + 1] = v;
          img.data[idx + 2] = v;
          img.data[idx + 3] = 255;
        }
      }
    }
    previewCtx.putImageData(img, 0, 0);
  }

  updateMeasureLabels(currentParticle);
  renderPreviewStrip(activeSample);

  function scheduleTarget() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      const token = ++genToken;
      const idx = gan.find(measureState, skipIndex);
      const sample = await gan.generate(gan.latent(idx));
      if (token !== genToken) return;
      prevField = activeField;
      activeSample = sample;
      activeField = gan.field(sample);
      currentParticle = idx;
      blendStart = performance.now();
      updateMeasureLabels(idx);
      renderPreviewStrip(sample);
    }, 35);
  }

  // Exports
  pngBtn.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `ocean-tile-strip-${gan.channels}x${gan.width}x${gan.height}.png`;
    link.href = previewCanvas.toDataURL('image/png');
    link.click();
  });

  jsonBtn.addEventListener('click', () => {
    const measures = {};
    for (const m of gan.measures) {
      measures[m.name] = m.values[currentParticle];
    }
    const payload = {
      channels: gan.channels,
      height: gan.height,
      width: gan.width,
      wrap: gan.wrap,
      measures,
      data: Array.from(activeSample, (v) => Number(v.toFixed(5))),
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `ocean-tile-${gan.channels}x${gan.width}x${gan.height}.json`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Sizing
  function resize() {
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  window.addEventListener('resize', resize);
  resize();

  // Animation loop
  const posAttr = waterGeo.attributes.position;
  const colAttr = waterGeo.attributes.color;
  const heightScale = 1.15;
  let phase = 0;
  let lastTime = performance.now();
  let rafId = 0;

  function updateSurface(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    phase = (phase + dt * loopSpeed * 2.2) % gan.channels;

    let blend = 1;
    if (prevField) {
      const t = (now - blendStart) / blendDuration;
      if (t >= 1) {
        prevField = null;
        blend = 1;
      } else {
        blend = t * t * (3 - 2 * t);
      }
    }

    const seg = gridSegs + 1;
    const invSeg = 1 / gridSegs;
    const w = gan.width;
    const h = gan.height;

    for (let iz = 0; iz < seg; iz++) {
      const v = iz * invSeg * tileRepeat * h;
      const rowOffset = iz * seg;
      for (let ix = 0; ix < seg; ix++) {
        const u = ix * invSeg * tileRepeat * w;
        const idx = rowOffset + ix;

        let sampleH = activeField(phase, v, u);
        if (prevField) {
          sampleH = prevField(phase, v, u) * (1 - blend) + sampleH * blend;
        }

        posAttr.setY(idx, sampleH * heightScale);

        // Color ramp from deep trough to sunlit crest & subtle seafoam
        const norm = Math.max(0, Math.min(1, (sampleH + 0.85) / 1.7));
        if (norm < 0.45) {
          tmpColor.copy(deepColor).lerp(midColor, norm / 0.45);
        } else if (norm < 0.8) {
          tmpColor.copy(midColor).lerp(crestColor, (norm - 0.45) / 0.35);
        } else {
          tmpColor.copy(crestColor).lerp(foamColor, (norm - 0.8) / 0.2);
        }
        colAttr.setXYZ(idx, tmpColor.r, tmpColor.g, tmpColor.b);
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    waterGeo.computeVertexNormals();

    controls.update();
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(updateSurface);
  }

  rafId = requestAnimationFrame(updateSurface);

  return () => {
    cancelAnimationFrame(rafId);
    clearTimeout(debounceTimer);
    resizeObserver.disconnect();
    window.removeEventListener('resize', resize);
    controls.dispose();
    renderer.dispose();
  };
}
