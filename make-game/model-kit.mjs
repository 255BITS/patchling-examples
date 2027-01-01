/**
 * The model kit runs inside the page with the code of a 3D model. It says what holds, writes the GLB
 * file, and takes pictures of the model from four sides and in the poses of every clip.
 *
 * It is sent to the page as text, so it can use nothing from outside the function.
 *
 * Taken from the Build 3D step of nanoodle (https://github.com/nanoodlecom/nanoodle-js). MIT license,
 * see play-kit-LICENSE.txt.
 */
export function modelKit() {
  const errors = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const note = (m) => { m = String(m?.stack ? m.stack.split("\n").slice(0, 3).join(" | ") : m).slice(0, 400); if (errors.length < 12 && !errors.includes(m)) errors.push(m); };
  addEventListener("error", (e) => note((e.message || e.error) + (e.lineno ? " (line " + e.lineno + ":" + e.colno + ")" : "")), true);
  addEventListener("unhandledrejection", (e) => note("unhandled rejection: " + (e.reason?.stack || e.reason)));
  const ready = async () => { for (let i = 0; i < 100 && document.readyState !== "complete"; i++) await wait(20); };
  const surface = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const base64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  /** A labelled picture of rows of tiles, for the model to look at. */
  function board(rows, w, h) {
    const cols = Math.max(...rows.map((r) => r.tiles.length)), c = surface(Math.max(320, cols * (w + 6) + 6), rows.length * (h + 28) + 6), x = c.getContext("2d");
    x.fillStyle = "#3a4152"; x.fillRect(0, 0, c.width, c.height); x.font = "14px sans-serif";
    rows.forEach(({ label, tiles }, r) => { const y = r * (h + 28) + 6; x.fillStyle = "#fff"; x.fillText(label.slice(0, 90), 8, y + 14); tiles.forEach((t, i) => { const left = 6 + i * (w + 6); for (let a = 0; a < w; a += 12) for (let b = 0; b < h; b += 12) { x.fillStyle = (a + b) / 12 % 2 ? "#59627a" : "#4d556b"; x.fillRect(left + a, y + 20 + b, Math.min(12, w - a), Math.min(12, h - b)); } x.drawImage(t, left, y + 20, w, h); }); });
    return c.toDataURL("image/jpeg", .86);
  }

  const kit = {
    /** window.sculpture → { model (GLB in base64), image, look, info, found, errors } */
    async sculpture() {
      await ready(); const s = window.sculpture, k = window.kit3d, found = {}, out = { found, errors }; if (!s || typeof s.build !== "function") { note("window.sculpture with a build() function is missing"); return out; }
      let made, m; try { made = k.write(s.build(k.build), { clips: s.clips || {} }); m = k.model(made.bytes); await ready(); } catch (e) { note(e); return out; }
      const tall = Math.max(...m.size) || 1, at = (clip, time, loop = true) => { const w = k.pose(m, { clip, time, loop }); return m.parts.flatMap((p) => { const b = w[p.node], q = []; for (let i = 0; i < p.pos.length; i += Math.max(3, Math.floor(p.pos.length / 90) * 3)) { const [x, y, z] = p.pos.subarray(i, i + 3); q.push([0, 1, 2].map((r) => b[r] * x + b[4 + r] * y + b[8 + r] * z + b[12 + r])); } return q; }); };
      const far = (a, b) => a.reduce((n, p, i) => Math.max(n, Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2])), 0) / tall;
      found.solid = { ok: m.triangles > 0 && m.triangles <= 1e5, why: m.triangles + " triangles. Stay under 100000" };
      found.grounded = { ok: m.min[1] > -.04 * tall, why: "the lowest point is at y = " + m.min[1].toFixed(2) + ". The ground is y = 0" };
      found.parts = { ok: !made.missing.length && !made.twice.length, why: [made.missing.length && "clips move parts that do not exist: " + made.missing.join(", "), made.twice.length && "several parts are called " + made.twice.join(", ")].filter(Boolean).join("; ") };
      const rest = new Map(m.clips.map((c) => [c, at(c.name, 0)])), asleep = m.clips.filter((c) => Math.max(...[.13, .25, .5, .75, .9].map((t) => far(rest.get(c), at(c.name, t * c.seconds)))) < .004), jump = m.clips.filter((c) => c.loop && far(rest.get(c), at(c.name, c.seconds, false)) > .02);
      const lost = Object.keys(s.clips || {}).filter((n) => !m.clips.some((c) => c.name === n)); found.moves = { ok: !asleep.length && !lost.length, why: "nothing visible moves in " + [...asleep.map((c) => c.name), ...lost].join(", ") }; found.loops = { ok: !jump.length, why: "the end does not meet the start in " + jump.map((c) => c.name).join(", ") + ". Set loop: false if it plays once" };
      const near = photos(m, false), image = near({ w: 1024, h: 1024, turn: 35, sky: ["#dfe7f2", "#b9c3d3"] }), photo = photos(m), sides = [["front", 0], ["side", 90], ["back", 180], ["from above", 35, 50]].map(([, turn, lift]) => photo({ w: 300, h: 300, turn, lift })), rows = [{ label: "front, side, back, from above", tiles: sides }];
      for (const c of m.clips.slice(0, 7)) rows.push({ label: c.name + ", " + c.seconds.toFixed(2) + " s", tiles: [0, 1, 2, 3, 4, 5].map((i) => photo({ w: 220, h: 220, turn: 50, clip: c.name, time: c.seconds * i / (c.loop ? 6 : 5) * .999, loop: c.loop })) }); const look = board(rows, 230, 230); photo.close(); near.close();
      return { ...out, model: base64(made.bytes), image: image.toDataURL("image/png"), look, info: about(m) };
    },
  };
  const about = (m) => ({ size: m.size.map((v) => +v.toFixed(3)), floor: +m.min[1].toFixed(3), triangles: m.triangles, clips: m.clips.map((c) => ({ name: c.name, seconds: +c.seconds.toFixed(3), ...(c.loop === false && { loop: false }) })), parts: [...new Set(m.names)].slice(0, 60) });
  /** Pictures of one model. The camera stands so that every pose of every clip fits, or only the model at rest. */
  function photos(m, moving = true) {
    const v = window.kit3d.view(16, 16), lo = [...m.min], hi = [...m.max]; if (moving) for (const c of m.clips.slice(0, 7)) for (const t of [.25, .5, .75]) { const b = window.kit3d.bounds(m, { clip: c.name, time: c.seconds * t }); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.min[i]); hi[i] = Math.max(hi[i], b.max[i]); } }
    const mid = lo.map((x, i) => (x + hi[i]) / 2), reach = Math.hypot(...hi.map((x, i) => x - lo[i])) / 2 || 1, b = window.kit3d.build, floor = window.kit3d.make(b.tube(reach * 1.05, reach * 1.05, reach * .02, { color: "#8792a5", rough: 1 }, { at: [0, -reach * .0105, 0], detail: 64 }));
    const photo = ({ w, h, turn = 0, lift = 14, sky = null, clip, time, loop }) => { v.canvas.width = w; v.canvas.height = h; const a = turn * Math.PI / 180, e = lift * Math.PI / 180, slope = Math.tan(15 * Math.PI / 180) * .92; let far = reach * 1.2; for (let i = 0; i < 8; i++) { const [x, y, z] = [0, 1, 2].map((k) => (i >> k & 1 ? hi : lo)[k] - mid[k]), back = x * Math.sin(a) + z * Math.cos(a), near = y * Math.sin(e) + back * Math.cos(e); far = Math.max(far, near + Math.abs(x * Math.cos(a) - z * Math.sin(a)) / slope * h / w, near + Math.abs(y * Math.cos(e) - back * Math.sin(e)) / slope); }
       v.draw({ eye: [mid[0] + far * Math.sin(a) * Math.cos(e), mid[1] + far * Math.sin(e), mid[2] + far * Math.cos(a) * Math.cos(e)], look: mid, fov: 30, near: far / 100, far: far * 4, sky, shadowSize: reach * 1.3, sun: { from: [Math.sin(a + .7) * 5, 7, Math.cos(a + .7) * 5] }, things: [{ model: m, clip, time, loop }, sky && { model: floor, at: [mid[0], m.min[1], mid[2]] }] }); const c = surface(w, h); c.getContext("2d").drawImage(v.canvas, 0, 0); return c; };
    photo.close = v.close; return photo;
  }
  window.__kit = kit;
}
