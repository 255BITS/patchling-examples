'use strict';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const message = document.querySelector('#message');
const held = new Set();
const player = { x: 0, y: 0, vy: 0, facing: 1, ground: null };
const body = { w: 8, h: 13 };
let level, rules, platforms = [], patrols = [], time = 0, jumped = false, delivered = false;

function restart(label = 'Reach the beacon') {
  if (!level) return;
  player.x = level.spawn.x;
  player.y = level.spawn.y;
  player.vy = 0;
  player.ground = null;
  jumped = false;
  delivered = false;
  message.textContent = label;
}

function loadLevel(project) {
  ({ level, rules } = project);
  platforms = level.platforms.map(p => ({ ...p, home: p.x }));
  const lanes = platforms.filter(p => p.patrol);
  patrols = Array.from({ length: rules.enemyCount }, (_, i) => ({
    lane: lanes[i % lanes.length],
    offset: (i * 0.382 + 0.36) % 1,
  }));
  time = 0;
  held.clear();
  restart();
}

// Only the host page supplies validated JSON. The preview never executes an edited file.
window.addEventListener('message', event => {
  if (event.source === parent && event.origin === location.origin && event.data?.type === 'beacon-level') {
    loadLevel(event.data.project);
  }
});

function keyDown(key) {
  if (key === 'jump' && !held.has(key)) jumped = true;
  held.add(key);
}
const keys = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump' };
for (const type of ['keydown', 'keyup']) {
  window.addEventListener(type, event => {
    if (event.target.closest('button') && event.code === 'Space') return;
    const key = keys[event.code];
    if (!key) return;
    event.preventDefault();
    if (type === 'keydown') keyDown(key);
    else held.delete(key);
  });
}
window.addEventListener('blur', () => { held.clear(); jumped = false; });
for (const button of document.querySelectorAll('[data-key]')) {
  const key = button.dataset.key;
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    keyDown(key);
  });
  button.addEventListener('lostpointercapture', () => held.delete(key));
  // Keyboard activation of a touch control performs a short move.
  button.addEventListener('click', event => {
    if (event.detail !== 0) return;
    keyDown(key);
    setTimeout(() => held.delete(key), 120);
  });
}
document.querySelector('#restart').addEventListener('click', () => { restart(); canvas.focus(); });

function beetleX({ lane, offset }) {
  const span = lane.width - 12;
  const distance = (time * rules.enemySpeed + offset * 2 * span) % (2 * span);
  return lane.x + 2 + Math.min(distance, 2 * span - distance);
}

function step(dt) {
  if (delivered) return;
  time += dt;
  for (const p of platforms) {
    const next = p.home + p.travel * Math.sin(time * 1.8);
    if (player.ground === p) player.x += next - p.x;
    p.x = next;
  }
  const dir = Number(held.has('right')) - Number(held.has('left'));
  if (dir) player.facing = dir;
  player.x = Math.max(0, Math.min(canvas.width - body.w, player.x + dir * rules.runSpeed * dt));
  if (jumped && player.ground) player.vy = -rules.jumpSpeed;
  jumped = false;
  const feet = player.y + body.h;
  player.vy += rules.gravity * dt;
  player.y += player.vy * dt;
  player.ground = null;
  if (player.vy >= 0) {
    for (const p of platforms) {
      if (feet <= p.y + 0.01 && player.y + body.h >= p.y &&
          player.x < p.x + p.width && player.x + body.w > p.x) {
        player.y = p.y - body.h;
        player.vy = 0;
        player.ground = p;
      }
    }
  }
  if (player.y > canvas.height) return restart('Missed! Try again');
  for (const bug of patrols) {
    const x = beetleX(bug);
    if (player.x < x + 8 && player.x + body.w > x && player.y < bug.lane.y && player.y + body.h > bug.lane.y - 6) {
      return restart('Beetle! Try again');
    }
  }
  if (Math.abs(player.x + 4 - level.beacon.x) < 11 && Math.abs(player.y + body.h - level.beacon.y) < 18) {
    delivered = true;
    message.textContent = 'Beacon lit! Delivery complete.';
  }
}

// Draw the landscape once at the native pixel resolution.
const sky = document.createElement('canvas');
sky.width = canvas.width;
sky.height = canvas.height;
const bg = sky.getContext('2d');
function rect(context, color, x, y, w, h) {
  context.fillStyle = color;
  context.fillRect(Math.round(x), Math.round(y), w, h);
}
function landscape() {
  const gradient = bg.createLinearGradient(0, 0, 0, 225);
  gradient.addColorStop(0, '#e9987b');
  gradient.addColorStop(0.64, '#f8d39d');
  gradient.addColorStop(1, '#b6c6a3');
  bg.fillStyle = gradient;
  bg.fillRect(0, 0, 480, 240);
  for (let y = -22; y < 22; y += 2) {
    const half = Math.round(Math.sqrt(22 * 22 - y * y));
    rect(bg, '#fff0bc', 343 - half, 53 + y, half * 2, 2);
  }
  for (const [x, y, w] of [[18, 47, 49], [36, 43, 24], [115, 75, 48], [129, 71, 22], [363, 59, 60], [389, 54, 21]]) {
    rect(bg, '#f8d3ac', x, y, w, 3);
  }
  const ridges = [
    ['#c8a899', 112, 22, 0.025, 1.4], ['#9daba0', 134, 28, 0.030, 2.7],
    ['#72978c', 156, 30, 0.037, 0.4], ['#467d75', 187, 22, 0.046, 3.7],
  ];
  for (const [color, base, height, frequency, phase] of ridges) {
    for (let x = 0; x < 480; x += 2) {
      const profile = (Math.sin(x * frequency + phase) + 0.36 * Math.sin(x * frequency * 2.5)) * height;
      const y = Math.round(base + profile);
      rect(bg, color, x, y, 2, 240 - y);
      if (base >= 156 && x % 6 === 0) {
        const h = 3 + Math.abs(Math.round(3 * Math.sin(x)));
        rect(bg, color, x, y - h, 1, h);
        rect(bg, color, x - 1, y - h + 2, 3, h);
      }
    }
  }
}
landscape();
const paint = (color, x, y, w, h) => rect(ctx, color, x, y, w, h);
function drawPlatform(p) {
  const x = Math.round(p.x), y = p.y, w = p.width;
  if (p.travel) {
    paint('#e4c588', p.home - p.travel, y + 4, p.travel * 2 + w, 1);
    paint('#4a403b', x, y, w, 6);
    paint('#f8c461', x, y, w, 2);
    for (let i = 3; i < w - 3; i += 8) paint('#b28146', x + i, y + 3, 4, 2);
    return;
  }
  paint('#354d49', x + 3, y + 6, w - 6, 13);
  for (let i = 6; i < w - 8; i += 9) {
    const depth = 8 + Math.round(6 * Math.sin(i));
    paint('#354d49', x + i, y + 15, 7, depth);
    paint('#526458', x + i, y + 13, 2, depth - 2);
  }
  paint('#726e55', x, y + 3, w, 6);
  paint('#3c6451', x, y, w, 4);
  paint('#b8c982', x, y, w, 2);
  for (let i = 7; i < w - 3; i += 13) {
    paint('#9fb978', x + i, y - 2, 2, 3);
    paint('#94a771', x + i + 2, y + 3, 4, 2);
  }
}
function draw() {
  ctx.drawImage(sky, 0, 0);
  platforms.forEach(drawPlatform);
  const { x, y } = level.beacon;
  paint('#434d43', x - 3, y - 28, 5, 28);
  paint('#f5cc78', x - 1, y - 24, 1, 23);
  paint('#403e3a', x - 6, y - 34, 11, 10);
  paint(delivered ? '#fff6ba' : '#ffc960', x - 4, y - 32, 7, 6);
  paint('#a6533f', x - 7, y - 35, 13, 2);
  paint('#724637', x - 4, y - 37, 7, 2);
  for (const bug of patrols) {
    const bx = Math.round(beetleX(bug)), by = bug.lane.y;
    paint('#3d383b', bx, by - 5, 9, 4);
    paint('#ac5142', bx + 1, by - 7, 6, 4);
    paint('#ffd78b', bx + 7, by - 5, 1, 2);
    paint('#3d383b', bx + 1, by - 1, 2, 1);
    paint('#3d383b', bx + 6, by - 1, 2, 1);
  }
  const px = Math.round(player.x), py = Math.round(player.y);
  paint('#293d3e', px, py + 3, 8, 9);
  paint('#f9c795', px + (player.facing > 0 ? 3 : 0), py + 2, 5, 4);
  paint('#a54f39', px, py, 7, 3);
  paint('#ea955b', px + (player.facing > 0 ? 2 : -1), py + 2, 8, 1);
  paint('#dd8253', px, py + 6, 7, 4);
  paint('#fff0b7', px - player.facing * 2, py + 5, 8, 2);
  paint('#263b3b', px, py + 11, 3, 2);
  paint('#263b3b', px + 5, py + 11, 3, 2);
}

let last = 0, accumulator = 0;
function frame(now) {
  accumulator += Math.min((now - last) / 1000, 0.05);
  last = now;
  if (level) {
    while (accumulator >= 1 / 120) { step(1 / 120); accumulator -= 1 / 120; }
    draw();
  } else accumulator = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
