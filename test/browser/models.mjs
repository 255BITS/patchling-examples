// Run with the optional browser tests in README.md. All provider traffic uses fixtures.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const catalog = JSON.parse(await readFile(new URL("../fixtures/demo-models.json", import.meta.url)));
const rows = source => Object.entries(source).map(([id, model]) => ({ id, name: id, ...model }));
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_BIN }); });
after(async () => { await browser?.close(); });

async function openDemo(t, name, respond) {
  const page = await browser.newPage({ viewport: { width: 320, height: 780 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (route.request().method() === "GET") {
      const reply = await respond(url);
      if (reply) return route.fulfill({ headers: { "access-control-allow-origin": "*" }, ...reply });
    }
    errors.push("Unexpected request to " + url.origin + url.pathname);
    return route.abort();
  });
  await page.goto(new URL("../../" + name + ".html", import.meta.url).href);
  return page;
}

test("a saved key can be corrected or canceled with the keyboard at phone width", async t => {
  const page = await openDemo(t, "index", url => {
    if (url.hostname === "esm.sh") return { contentType: "text/javascript", body: "export {}" };
    if (url.pathname.endsWith("/v1/models")) return { json: { data: rows(catalog.text) } };
  });
  const active = () => page.evaluate(() => document.activeElement.id);
  const input = page.locator("#keyinput");
  await page.click("#pastebtn");
  assert.equal(await active(), "keyinput");
  await input.fill("  ");
  await page.click("#keysave");
  assert.equal(await active(), "keyinput");
  assert.equal(await input.inputValue(), "");
  assert.match(await page.innerText("#authnote"), /Paste a key/);
  await input.fill("fixture");
  assert.equal(await page.textContent("#authnote"), "");
  for (const key of ["Enter", "Escape"]) {
    await input.dispatchEvent("keydown", { key, isComposing: true });
    assert.equal(await input.inputValue(), "fixture");
    assert.ok(await input.isVisible());
  }
  await input.press("Escape");
  assert.equal(await active(), "pastebtn");
  await page.click("#pastebtn");
  await input.fill("fixture");
  await input.press("Enter");
  assert.equal(await active(), "status");
  assert.equal(await input.inputValue(), "");
  assert.ok(await page.isVisible("#signout"));
  await page.click("#signout");
  assert.equal(await active(), "status");
  assert.ok(await page.isVisible("#pastebtn"));
});

test("a stalled engine leaves Play and model controls usable, with a retry after a failed catalog", async t => {
  const engine = Promise.withResolvers();
  const first = Promise.withResolvers();
  let calls = 0;
  const id = "TEE/lab/" + "extended-model-name-".repeat(4);
  const data = [...rows(catalog.text), { id, owned_by: "google" }];
  const page = await openDemo(t, "index", url => {
    if (url.hostname === "esm.sh") return engine.promise;
    if (url.pathname.endsWith("/v1/models")) return ++calls === 1 ? first.promise : { json: { data } };
  });
  try {
    const change = page.getByRole("button", { name: "Change diff model" });
    const search = page.locator("#modelsearch");
    assert.equal(await page.locator("#sample").isDisabled(), true);
    await page.locator("#play").click();
    await page.locator("#playclose").waitFor();
    await page.keyboard.press("Escape");
    await change.click();
    await search.fill("custom");
    await search.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    await search.press("Escape");
    assert.equal(await change.getAttribute("aria-expanded"), "false");
    assert.ok(await change.evaluate(node => node === document.activeElement));
    await change.click();
    first.resolve({ status: 503, body: "offline" });
    await page.getByText(/reopen to retry/).waitFor();
    assert.equal(calls, 1);
    await page.locator("#modelcancel").click();
    await change.click();
    await search.fill("extended");
    const result = page.locator("#modellist button").filter({ hasText: id });
    await result.waitFor();
    assert.ok(await result.evaluate(node => node.scrollWidth <= node.clientWidth));
    await result.click();
    assert.equal(await page.locator("#modelname-diff").textContent(), id);
    assert.ok(await change.evaluate(node => node === document.activeElement));
    await page.getByRole("button", { name: "Change apply model" }).click();
    await search.fill("other/exact-id");
    await search.press("Enter");
    assert.equal(await page.locator("#modelname-apply").textContent(), "other/exact-id");
    assert.match(await page.locator("#modelprice-apply").textContent(), /Unlisted/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(calls, 2);
  } finally {
    first.resolve({ status: 503, body: "" });
    engine.resolve({ status: 503, body: "" });
  }
  await page.locator("#engine-alert").filter({ hasText: /could not load/ }).waitFor();
  assert.equal(await page.locator("#play").isEnabled(), true);
});

test("Picture Me restores both choices through a delayed catalog, crop change and reload", async t => {
  const ready = Promise.withResolvers();
  const page = await openDemo(t, "pictureme", async url => {
    if (url.hostname !== "nano-gpt.com") return;
    await ready.promise;
    const data = rows(url.pathname.includes("image-models") ? catalog.images : catalog.text);
    return { json: { data: [...data, { ...data[0], id: " " + data[0].id + " ", pricing: null }] } };
  });
  const choices = { img: "bytedance/seedream-v5.5/edit", fuse: "qwen/qwen4-35b-a3b" };
  try {
    await page.locator("details.adv summary").click();
    for (const [key, id] of Object.entries(choices)) {
      await page.locator("#" + key + "Model").selectOption(id);
      await page.locator("#" + key + "ModelCustom").fill("custom/" + key);
    }
  } finally { ready.resolve(); }
  await page.waitForFunction(() => document.querySelector("#catalogState").textContent === "");
  await page.locator("#imgSize").selectOption("square");
  for (const [key, id] of Object.entries(choices)) {
    const select = page.locator("#" + key + "Model");
    assert.equal(await select.inputValue(), "");
    const options = await select.locator("option").evaluateAll(nodes => nodes.map(n => n.value.trim()));
    assert.equal(new Set(options).size, options.length);
    await page.locator("#" + key + "ModelCustom").fill("");
    assert.equal(await select.inputValue(), id);
  }
  assert.match(await page.locator("#imgChoice").textContent(), /0\.028/);
  assert.match(await page.locator("#fuseChoice").textContent(), /input.*output/);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#catalogState").textContent === "");
  for (const [key, id] of Object.entries(choices)) assert.equal(await page.locator("#" + key + "Model").inputValue(), id);
});

test("Picture Me keeps a canceled look draft without repeating a paid request", async t => {
  const page = await openDemo(t, "pictureme", url => {
    if (url.hostname === "nano-gpt.com") {
      return { json: { data: rows(url.pathname.includes("image-models") ? catalog.images : catalog.text) } };
    }
  });
  await page.click("#pastebtn");
  await page.fill("#keyinput", "test-only");
  await page.click("#keysave");
  const finish = Promise.withResolvers();
  let calls = 0;
  await page.route("**/chat/completions", async route => {
    calls++;
    await finish.promise;
    await route.fulfill({ json: { choices: [{ finish_reason: "stop", message: { content: "late reply" } }] } });
  });
  const active = () => page.evaluate(() => document.activeElement.id);
  const prompt = page.locator("#addPrompt");
  await page.click(".chip.add");
  await page.click("#addSave");
  assert.equal(await active(), "addName");
  await page.fill("#addName", "Night");
  await page.click("#addSave");
  assert.equal(await active(), "addPrompt");
  await prompt.fill("neon and chrome");
  await page.check("#addEnhance");
  for (const key of ["Enter", "Escape"]) {
    await prompt.dispatchEvent("keydown", { key, isComposing: true });
    assert.ok(await prompt.isVisible());
    assert.equal(calls, 0);
  }
  try {
    await Promise.all([page.waitForRequest("**/chat/completions"), prompt.press("Enter")]);
    assert.equal(await active(), "addCancel");
    assert.equal(await page.innerText("#addCancel"), "Stop");
    await page.keyboard.press("Enter");
  } finally { finish.resolve(); }
  await page.click(".chip.add");
  assert.equal(await prompt.inputValue(), "neon and chrome");
  assert.equal(await page.isChecked("#addEnhance"), false);
  await page.click("#addSave");
  const added = page.locator(".chiptog").filter({ hasText: "Night" });
  assert.equal(await added.count(), 1);
  assert.equal(await added.getAttribute("title"), "neon and chrome");
  assert.equal(calls, 1);
});

test("gallery links cover every editor and each one links back to the gallery", async t => {
  const page = await openDemo(t, "gallery", () => {});
  const feature = page.locator("#saltmere");
  const root = "https://255bits.github.io/patchling-saltmere/";
  assert.deepEqual(await feature.locator("a").evaluateAll(links => links.map(a => a.href)), [
    root, root + "play/", root + "#patch", "https://gptdiff.255labs.xyz/examples/saltmere/",
    "https://github.com/255BITS/patchling-saltmere",
  ]);
  const cover = feature.locator("img");
  await cover.scrollIntoViewIfNeeded();
  await cover.evaluate(img => img.decode());
  assert.ok(await cover.evaluate(img => img.naturalWidth > 0));
  const projects = page.locator(".project-link");
  const names = await projects.evaluateAll(cards => cards.map(card => card.getAttribute("href")));
  assert.deepEqual([...names].sort(), [
    "comic", "count", "game", "index", "marvis", "object3d", "overlay",
    "patch-rescue", "pictureme", "relevance", "resume", "static-site",
  ].map(name => name + ".html"));
  for (const [i, name] of names.entries()) {
    const source = await readFile(new URL("../../" + name, import.meta.url), "utf8");
    assert.match(source, /class="ps-index" href="gallery\.html"/);
    const image = projects.nth(i).locator("img");
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(img => img.decode());
    assert.ok(await image.evaluate(img => img.naturalWidth > 0));
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test("the local comic storyboard follows the draft, including invalid JSON and plain-text dialogue", async t => {
  const page = await openDemo(t, "comic", url => {
    if (url.hostname === "esm.sh") return { contentType: "text/javascript", body: "export {}" };
    if (url.pathname.endsWith("/v1/models")) return { json: { data: rows(catalog.text) } };
  });
  const first = page.locator("#ph .storyboard button").first();
  await first.waitFor();
  assert.match(await page.innerText("#render-cost"), /0\.06.*ideogram\/v4\.6/);
  assert.equal(await page.isChecked("#liveedit"), false);
  assert.equal(await page.isDisabled("#export"), true);
  await first.click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "editor");
  assert.match(await page.innerText("#activelabel"), /01-ignition/);
  const text = "<img src=x> No markup";
  await page.fill("#editor", JSON.stringify({ caption: "New scene", dialogue: [{ text }] }));
  assert.match(await first.innerText(), /No markup/);
  assert.equal(await first.locator("img").count(), 0);
  await page.locator("#preview-panel details:has(#pagePrompt) summary").click();
  assert.ok((await page.innerText("#pagePrompt")).includes(text));
  await page.fill("#editor", "{");
  assert.equal(await first.count(), 0);
  assert.match(await page.innerText("#ph"), /invalid JSON/i);
  assert.equal(await page.innerText("#render-cost"), "");
});
