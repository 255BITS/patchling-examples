import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const catalog = JSON.parse(read('test/fixtures/demo-models.json'));
const pages = ['index', 'overlay', 'object3d', 'comic', 'marvis', 'count'];
test('the price guide matches the verified catalog date and per-image rates', () => {
  const guide = read('README.md');
  assert.ok(guide.includes(catalog.verifiedOn));
  for (const [name, model, size] of [
    ['FLUX 3.1 Image', 'blackforestlabs/flux-3.1/image', '1k'],
    ['Ideogram 4.6', 'ideogram/v4.6', 'portrait_4_3'],
    ['Recraft V4.1 Flash V2', 'recraft/v4.1/flash/v2/text-to-image', '768x1024'],
    ['FLUX.3 Image Klein Edit', 'blackforestlabs/flux-3/klein/edit-image', '768x768'],
  ]) {
    const rate = catalog.images[model].pricing.per_image[size];
    assert.ok(guide.split('\n').some(line => line.includes(name) && line.includes('$' + rate)), name);
  }
});

const declaration = (html, name) => html.match(new RegExp(`const ${name}\\s*= [^;]+;`))[0];

function settings(html, saved) {
  const helper = html.slice(html.indexOf('const storedModel ='), html.indexOf('const NANOGPT ='));
  return runInNewContext([
    declaration(html, 'DEFAULT_MODEL'), declaration(html, 'APPLY_DEFAULT'),
    declaration(html, 'PINNED'), helper,
    html.match(/let MODEL = [^;]+;/)[0], html.match(/let APPLY = [^;]+;/)[0],
    '({ MODEL, APPLY, PINNED })',
  ].join('\n'), { pageSettings: { getItem: () => saved } });
}

for (const page of pages) {
  const html = read(`${page}.html`);
  test(`${page}: defaults and presets are supported, inexpensive models; custom choices survive`, () => {
    for (const saved of [null, 'xiaomi/mimo-v2.5-pro-ultraspeed', 'my/custom-model']) {
      const config = settings(html, saved);
      if (saved === 'my/custom-model') {
        assert.equal(config.MODEL, saved);
        assert.equal(config.APPLY, saved);
        continue;
      }
      assert.equal(config.MODEL, 'tencent/hy4-flash');
      assert.equal(config.APPLY, config.MODEL);
      assert.equal(new Set(config.PINNED).size, config.PINNED.length);
      for (const id of [config.MODEL, config.APPLY, ...config.PINNED]) {
        const model = catalog.text[id];
        assert.ok(model, `not in the verified catalog: ${id}`);
        assert.ok(model.architecture.output_modalities.includes('text'));
        assert.ok(model.pricing.prompt <= 0.5 && model.pricing.completion <= 1);
      }
    }
  });

  test(`${page}: the actual demo client streams the selected model via chat completions`, async () => {
    const client = html.match(/function streamingCallLlm\(phase\) \{[^]*?\n\}/)[0];
    let body;
    const parser = html.match(/async function readCompletionStream\([^]*?\n\}/)[0];
    const api = runInNewContext(`${parser}\n${client}\nstreamingCallLlm`, {
      NANOGPT: 'https://nano-gpt.com', TextDecoder, performance, abort: null, getKey: () => 'test-key',
      $: () => ({}), words: (s) => String(s).split(/\s+/).length,
      priceOf: () => ({}), paintUsage() {}, appendText() {},
      prog: { inDone: 0, outDone: 0, cost: 0, liveIn: 0, liveOut: 0, liveCost: 0, unpriced: 0 },
      fetch: async (url, init) => {
        assert.equal(url, 'https://nano-gpt.com/api/v1/chat/completions');
        body = JSON.parse(init.body);
        return new Response('data: {"choices":[{"delta":{"content":"diff"}}]}\n\ndata: [DONE]\n\n');
      },
    });
    const model = settings(html, null).MODEL;
    const result = await api('Generating diff')({ apiKey: 'test-key', model, messages: [{ role: 'user', content: 'edit' }] });
    assert.equal(body.model, model);
    assert.equal(body.stream, true);
    assert.equal(result.choices[0].message.content, 'diff');
  });
}

test('Picture Me fallbacks use current image-edit and text models with valid sizes', () => {
  const html = read('pictureme.html');
  const config = runInNewContext(`${declaration(html, 'FALLBACK_IMG')}\n${declaration(html, 'FALLBACK_FUSE')}\n({ FALLBACK_IMG, FALLBACK_FUSE })`);
  for (const fallback of config.FALLBACK_IMG) {
    const model = catalog.images[fallback.id];
    assert.ok(model, `not in the verified image catalog: ${fallback.id}`);
    assert.equal(model.capabilities.image_to_image, true);
    for (const size of fallback.res) {
      assert.ok(model.resolutions.includes(size), `${fallback.id}: ${size}`);
      assert.equal(fallback.prices?.[size] ?? fallback.price, model.pricing.per_image[size]);
    }
    const limits = model.input_image_constraints?.provider;
    if (limits?.min_width) assert.equal(fallback.minSide, Math.max(limits.min_width, limits.min_height));
    for (const ratio of fallback.ratios || []) assert.ok(model.ratios.includes(ratio));
    assert.equal(fallback.price, model.pricing.per_image[fallback.res[0]]);
  }
  for (const fallback of config.FALLBACK_FUSE) assert.ok(catalog.text[fallback.id]);
});

test('MARVIS embedded and on-disk image defaults agree and use a supported resolution', () => {
  const html = read('marvis.html');
  const config = runInNewContext(`${declaration(html, 'IMG_MODEL_DEFAULT')}\n${declaration(html, 'IMG_SIZE_DEFAULT')}\n({ model: IMG_MODEL_DEFAULT, size: IMG_SIZE_DEFAULT })`);
  const disk = JSON.parse(read('marvis/config.json')).image;
  assert.deepEqual({ ...config }, disk);
  assert.equal(runInNewContext(declaration(html, 'IMG_PRICE_EST') + ' IMG_PRICE_EST'), catalog.images[config.model].pricing.per_image[config.size]);
  assert.ok(catalog.images[config.model].resolutions.includes(config.size));
});

test('comic keeps its current typography model and a supported portrait size', () => {
  const html = read('comic.html');
  const config = runInNewContext(`${declaration(html, 'DEFAULT_MODEL_IMG')}\n${declaration(html, 'DEFAULT_SIZE')}\n({ model: DEFAULT_MODEL_IMG, size: DEFAULT_SIZE })`);
  const disk = JSON.parse(read('comic/config.json'));
  const limit = runInNewContext(declaration(html, 'PROMPT_LIMIT') + ' PROMPT_LIMIT');
  assert.equal(limit, catalog.images[config.model].max_prompt_characters);
  assert.deepEqual({ ...config }, { model: disk.model, size: disk.size });
  assert.equal(runInNewContext(declaration(html, 'IMG_PRICE_EST') + ' IMG_PRICE_EST'), catalog.images[config.model].pricing.per_image[config.size]);
  assert.ok(catalog.images[config.model].resolutions.includes(config.size));
});

test('each editor uses the shared current preset, and displayed rates preserve fractions of a cent', () => {
  const id = settings(read('index.html'), null).MODEL;
  for (const file of ['resume.js', 'patch-rescue/demo.mjs', 'static-site/project.mjs', 'game/project.mjs']) {
    assert.ok(read(file).includes(id), file);
  }
  for (const page of pages) {
    const price = runInNewContext(declaration(read(page + '.html'), 'px') + ' px');
    assert.equal(price(0.0225), '$0.0225');
    assert.equal(price(0.281), '$0.281');
    assert.equal(price(1), '$1.00');
  }
});

test('all three Picture Me orientations use advertised sizes, ratios and prices', () => {
  const html = read('pictureme.html');
  const api = runInNewContext([
    declaration(html, 'FALLBACK_IMG'),
    html.slice(html.indexOf('let priceById ='), html.indexOf('function isRestyleEdit')),
    html.slice(html.indexOf('function parseRatio('), html.indexOf('// Largest centered crop')),
    '({ FALLBACK_IMG, pickSize, imagePrice })',
  ].join('\n'));
  for (const fallback of api.FALLBACK_IMG) {
    const item = catalog.images[fallback.id];
    for (const [shape, ratio] of Object.entries({ square: '1:1', portrait: '2:3', landscape: '3:2' })) {
      const result = api.pickSize(fallback.id, shape);
      assert.ok(item.resolutions.includes(result.size));
      assert.equal(api.imagePrice(fallback.id, result.size), item.pricing.per_image[result.size]);
      if (item.ratios?.includes(ratio)) {
        assert.equal(result.ratio, ratio);
        assert.equal(result.size, '1k');
      } else {
        assert.equal(result.ratio, undefined);
        assert.equal(result.aspect, 1);
      }
    }
  }
});
