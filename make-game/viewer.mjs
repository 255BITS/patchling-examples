/** One page that shows a 3D model and plays its clips. It holds everything it needs and loads nothing. */
import { RULES } from './playtest.mjs';
import { stageKit } from './stage-kit.mjs';

/** Runs in the page. It is sent as text, so it can use nothing from outside the function. */
function show() {
  const { kit3d } = window;
  const stage = document.querySelector('main'), bar = document.querySelector('nav');
  const model = kit3d.model(document.querySelector('#model').textContent);
  const view = kit3d.view(960, 720), { canvas } = view;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', document.title + '. Use the arrow keys to turn it.');
  stage.append(canvas);

  const middle = model.size.map((side, i) => model.min[i] + side / 2);
  const reach = Math.hypot(...model.size) / 2 || 1;
  const floor = kit3d.make(kit3d.build.tube(reach * 1.15, reach * 1.15, reach * 0.02, { color: '#8792a5', rough: 1 }, { at: [0, -reach * 0.0105, 0], detail: 64 }));
  const clips = model.clips.map(clip => clip.name);
  let clip = clips[0], began = performance.now(), turn = 35, lift = 14, zoom = 1, drag = null;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  for (const name of clips) {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => { clip = name; began = performance.now(); playing = true; mark(); };
    bar.append(button);
  }
  const mark = () => { for (const button of bar.children) button.setAttribute('aria-pressed', String(button.textContent === clip)); };
  mark();

  const look = (dx, dy) => { turn -= dx; lift = Math.max(-5, Math.min(85, lift + dy)); };
  canvas.onpointerdown = e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => { if (drag) { look((e.clientX - drag[0]) * 0.4, (e.clientY - drag[1]) * 0.3); drag = [e.clientX, e.clientY]; } };
  canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(0.5, Math.min(2.5, zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  canvas.onkeydown = e => {
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key];
    if (step) { e.preventDefault(); look(...step); }
  };

  const frame = now => {
    const ratio = Math.min(2, devicePixelRatio || 1), w = Math.round(stage.clientWidth * ratio), h = Math.round(stage.clientHeight * ratio);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    const a = turn * Math.PI / 180, e = lift * Math.PI / 180, away = reach * 4.3 * zoom * Math.max(1, h / w);
    view.draw({
      eye: [middle[0] + away * Math.sin(a) * Math.cos(e), middle[1] + away * Math.sin(e), middle[2] + away * Math.cos(a) * Math.cos(e)],
      look: middle, fov: 30, near: away / 100, far: away * 6, shadowSize: reach * 1.6, sky: ['#dfe7f2', '#b9c3d3'],
      things: [{ model, clip, time: playing ? (now - began) / 1000 : 0 }, { model: floor, at: [middle[0], model.min[1], middle[2]] }],
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const escape = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** @param {string} title @param {string} glb the model as a data: URL */
export const viewer = (title, glb) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${RULES}">
<title>${escape(title)}</title>
<style>
  body { margin: 0; height: 100dvh; display: flex; flex-direction: column; background: #b9c3d3; color: #1d2633; font: 16px/1.5 system-ui, sans-serif; }
  h1 { margin: 0; padding: 16px 20px 12px; font-size: 18px; font-weight: 600; background: #dfe7f2; max-height: 30dvh; overflow: auto; }
  main { flex: 1; min-height: 0; }
  canvas { display: block; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  nav { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 20px 20px; }
  button { font: inherit; padding: 8px 16px; border: 1px solid #1d2633; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
  button[aria-pressed="true"] { background: #1d2633; color: #fff; }
  :focus-visible { outline: 3px solid #2c5ea8; outline-offset: 2px; }
</style>
<h1>${escape(title)}</h1>
<main></main>
<nav aria-label="Clips"></nav>
<script type="text/plain" id="model">${glb}</script>
<script>(${stageKit})();(${show})()</script>
</html>
`;
