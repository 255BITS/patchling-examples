// Runs the trained generator in the page and hands it to demo.js as `gan`.
// This file is not patched. The API it offers is described to the model in train-particlegan.py.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
ort.env.wasm.numThreads = 1; // Threads need cross-origin isolation, which static hosts lack.

const $ = id => document.getElementById(id);
const read = async (path, kind) => {
  const reply = await fetch(path);
  if (!reply.ok) throw new Error(`${path}: HTTP ${reply.status}`);
  return reply[kind]();
};

async function load() {
  const [info, model, latentBytes, network] = await Promise.all([
    read('gan.json', 'json'), read('model.onnx', 'arrayBuffer'),
    read('particles.bin', 'arrayBuffer'), read('generator.hndl', 'text'),
  ]);
  const session = await ort.InferenceSession.create(model);
  const [channels, height, width] = info.shape;
  const size = channels * height * width;
  const particles = new Float32Array(latentBytes);
  const count = particles.length / info.z_dim;

  // Calls share one session, so they run in order.
  let queue = Promise.resolve();
  const run = async z => {
    const input = new ort.Tensor('float32', z, [z.length / info.z_dim, info.z_dim]);
    const started = performance.now();
    const output = await session.run({ [session.inputNames[0]]: input });
    gan.calls += 1;
    gan.ms = performance.now() - started;
    $('host-stats').textContent = `${count} particles, last sample ${gan.ms.toFixed(0)} ms on your CPU`;
    return output[session.outputNames[0]].data;
  };

  const gan = {
    title: info.title, summary: info.summary, direction: info.direction,
    channels, height, width, axis: info.axis, wrap: info.wrap,
    count, zDim: info.z_dim, calls: 0, ms: 0,
    measures: info.measures.map(m => ({ ...m, values: Float32Array.from(m.values) })),

    // The learned code of one particle.
    latent: index => {
      const start = (((Math.round(index) % count) + count) % count) * info.z_dim;
      return particles.slice(start, start + info.z_dim);
    },
    // Blend two codes. t = 0 is a, t = 1 is b.
    mix: (a, b, t) => a.map((value, i) => value + (b[i] - value) * t),
    // The particle whose measures are closest to the wanted percentiles, each 0 to 1.
    // `skip` passes over that many closer matches, for variety.
    find: (wanted, skip = 0) => {
      const active = gan.measures.filter(m => m.name in wanted);
      const distance = i => active.reduce((sum, m) => sum + (m.percentiles[i] - wanted[m.name]) ** 2, 0);
      const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => distance(a) - distance(b));
      return order[skip % count];
    },
    // One sample (channels * height * width values in [-1, 1]) per code in z.
    generate: z => {
      const result = queue.then(() => run(Float32Array.from(z)));
      queue = result.catch(() => {});
      return result;
    },
    // Read a sample at fractional (channel, row, column), blending neighbors.
    // Wrapping axes repeat forever. Others clamp to the edge.
    field: (data, index = 0) => {
      const axes = [channels, height, width];
      const locate = (value, axis) => {
        const n = axes[axis], floor = Math.floor(value);
        const at = info.wrap[axis] ? k => ((k % n) + n) % n : k => Math.min(n - 1, Math.max(0, k));
        return [at(floor), at(floor + 1), value - floor];
      };
      const plane = (c, [y0, y1, fy], [x0, x1, fx]) => {
        const base = index * size + c * height * width;
        const top = data[base + y0 * width + x0] * (1 - fx) + data[base + y0 * width + x1] * fx;
        const low = data[base + y1 * width + x0] * (1 - fx) + data[base + y1 * width + x1] * fx;
        return top * (1 - fy) + low * fy;
      };
      return (c, y, x) => {
        const [c0, c1, fc] = locate(c, 0), rows = locate(y, 1), columns = locate(x, 2);
        const first = plane(c0, rows, columns);
        return fc ? first * (1 - fc) + plane(c1, rows, columns) * fc : first;
      };
    },
  };

  // The browser must reproduce the sample PyTorch computed from particle 0.
  const check = await gan.generate(gan.latent(0));
  const error = info.check.reduce((worst, [i, value]) => Math.max(worst, Math.abs(check[i] - value)), 0);
  if (!(error < 1e-3)) throw new Error(`Browser output differs from PyTorch by ${error}`);
  gan.calls = 0;

  document.title = info.title;
  $('host-title').textContent = info.title;
  $('host-direction').textContent = `“${info.direction}”`;
  $('host-network').textContent = network;
  $('host-command').hidden = !info.command;
  // The sentence stands out from the program that reads it.
  const [, program, sentence] = /^(python \S+ )?(.*)$/s.exec(info.command || '');
  $('host-command').firstChild.append(program || '', Object.assign(document.createElement('span'), { textContent: sentence }));
  for (const [name, value] of Object.entries(info.facts)) {
    $('host-facts').append(
      Object.assign(document.createElement('dt'), { textContent: name }),
      Object.assign(document.createElement('dd'), { textContent: value }));
  }
  $('host-files').append('Source: ');
  for (const file of ['data.py', 'generator.hndl', 'critic.hndl', 'training.json', 'demo.js', 'demo.css']) {
    $('host-files').append(Object.assign(document.createElement('a'), { href: file, textContent: file }), ' ');
  }
  return { gan, error };
}

window.particlegan = { ready: false, failure: null };
try {
  const { gan, error } = await load();
  Object.assign(window.particlegan, { gan, error });
  const { default: demo } = await import(new URL('demo.js', location.href));
  await demo({ gan, root: $('demo') });
  window.particlegan.ready = true;
} catch (failure) {
  window.particlegan.failure = String(failure?.stack || failure);
  $('host-stats').className = 'failed';
  $('host-stats').textContent = `The demo stopped: ${failure.message || failure}`;
  throw failure;
}
