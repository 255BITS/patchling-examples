// Run with the optional browser tests in README.md. No network or model requests.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const three = dirname(dirname(require.resolve("three")));
const { version } = JSON.parse(await readFile(join(three, "package.json")));
const cdn = `https://cdn.jsdelivr.net/npm/three@${version}/`;
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_BIN }); });
after(async () => { await browser?.close(); });

async function openStudio(t, { webgl = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  t.after(() => page.close());
  await page.route(/^https?:/, async route => {
    const url = route.request().url();
    if (url.startsWith(cdn)) return route.fulfill({ path: join(three, url.slice(cdn.length)) });
    if (url.startsWith("https://esm.sh/patchling@")) {
      return route.fulfill({ contentType: "text/javascript", body: "export {}" });
    }
    if (url.startsWith("https://nano-gpt.com/api/v1/models?")) return route.fulfill({ json: { data: [] } });
    assert.fail("Unexpected network request: " + url);
  });
  if (!webgl) await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto(new URL("../../object3d.html", import.meta.url).href);
  return page;
}

test("3D studio renders, orbits, resets without drift and exports the current scene", async t => {
  const page = await openStudio(t);
  const canvas = page.frameLocator("#pvframe").locator("canvas");
  const snapshot = () => canvas.evaluate(async canvas => {
    // Wait for input and the following renders, including any damped motion.
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return canvas.toDataURL();
  });
  await page.locator("#reset:enabled").waitFor();
  const first = await snapshot();
  assert.ok(first !== await snapshot(), "the starter object rotates");

  await page.uncheck("#live");
  const cfg = JSON.parse(await page.inputValue("#editor"));
  await page.fill("#editor", JSON.stringify({ ...cfg, autoRotate: false }));
  assert.ok(await page.isDisabled("#exp-glb"));
  await page.click("#refresh");
  await page.locator("#reset:enabled").waitFor();
  const start = await snapshot();
  const { x, y, width, height } = await canvas.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.7, y + height * 0.6, { steps: 4 });
  await page.mouse.up();
  assert.ok(start !== await snapshot(), "dragging orbits the stationary object");
  await page.click("#reset");
  assert.ok(start === await snapshot(), "reset restores the starting camera during damping");
  assert.ok(start === await snapshot(), "the camera stays still after reset");
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.wheel(0, -150);
  assert.ok(start !== await snapshot(), "scrolling zooms");
  await page.click("#reset");
  assert.ok(start === await snapshot(), "reset restores the zoom");

  for (const format of ["glb", "obj"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#exp-" + format),
    ]);
    assert.equal(download.suggestedFilename(), "model." + format);
    const data = await readFile(await download.path());
    if (format === "obj") {
      assert.match(data.toString(), /^v -?\d/m);
      assert.match(data.toString(), /^f \d/m);
    } else {
      assert.equal(data.toString("ascii", 0, 4), "glTF");
      assert.equal(data.readUInt32LE(8), data.length);
      const scene = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
      assert.equal(scene.meshes.length, 1);
      assert.equal(scene.images[0].mimeType, "image/png");
    }
  }
});

test("3D studio explains the WebGL 2 requirement and disables downloads without it", async t => {
  const page = await openStudio(t, { webgl: false });
  await page.locator("#refresh").waitFor();
  assert.match(await page.innerText("#preview-status"), /WebGL 2/);
  for (const id of ["reset", "exp-glb", "exp-obj"]) assert.ok(await page.isDisabled("#" + id));
});
