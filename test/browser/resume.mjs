// From the repository root:
// npm install --no-save --package-lock=false playwright-core patchling@0.3.5
// CHROME_BIN=/path/to/chrome node --test test/browser/resume.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const engineDir = dirname(require.resolve("patchling"));
const demo = new URL("../../resume.html", import.meta.url);
const response = diff => ({ choices: [{ message: { content: "```diff\n" + diff + "\n```" }, finish_reason: "stop" }] });
const diff = [
  "--- a/resume.md", "+++ b/resume.md", "@@ -1 +1 @@",
  "-# Morgan Reed", "+# Morgan Reed · Staff backend engineer",
  "--- a/theme.css", "+++ b/theme.css", "@@ -3 +3 @@",
  "-  --accent: #38684e;", "+  --accent: #123456;"
].join("\n");
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_BIN }); });
after(async () => { await browser?.close(); });

async function openDemo(t, complete) {
  const page = await browser.newPage();
  t.after(() => page.close());
  // Only the local files, the installed engine, and the fixture response are available.
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.href === "https://esm.sh/patchling@0.3.5") {
      return route.fulfill({ contentType: "text/javascript", body: 'export * from "/fixture/index.js";' });
    }
    const module = /^\/fixture\/([a-z0-9-]+\.js|parity\/prompts\.json)$/.exec(url.pathname);
    if (url.hostname === "esm.sh" && module) {
      const contentType = module[1].endsWith(".json") ? "application/json" : "text/javascript";
      return route.fulfill({ contentType, body: await readFile(join(engineDir, module[1])) });
    }
    if (url.href === "https://nano-gpt.com/api/v1/chat/completions" && complete) {
      return route.fulfill({ json: await complete(route.request().postDataJSON()) });
    }
    assert.fail("Unexpected network access: " + url.origin);
  });
  await page.goto(demo.href);
  await page.waitForFunction(() => !document.querySelector("#print").disabled);
  return page;
}

test("a goal updates both files and the live preview; undo restores both originals", async t => {
  let requests = 0;
  const page = await openDemo(t, body => {
    requests++;
    const prompt = body.messages.map(message => message.content).join("\n");
    for (const part of ["resume.md", "theme.css", "Tailor this for a staff backend role.", "Morgan Reed", "--accent"]) {
      assert.ok(prompt.includes(part), part);
    }
    return response(diff);
  });
  const original = await page.locator("#markdown, #theme").evaluateAll(nodes => nodes.map(n => n.value));
  await page.locator("#key").fill("offline-fixture");
  await page.locator("#apply").click();
  await page.getByText("Updated resume.md and theme.css.").waitFor();
  const paper = page.frameLocator("#preview");
  assert.match(await paper.locator("h1").innerText(), /Staff backend engineer/);
  assert.equal(await paper.locator("h2").first().evaluate(n => getComputedStyle(n).color), "rgb(18, 52, 86)");
  await page.locator("#undo").click();
  assert.deepEqual(await page.locator("#markdown, #theme").evaluateAll(nodes => nodes.map(n => n.value)), original);
  assert.equal(await paper.locator("h1").innerText(), "Morgan Reed");
  assert.equal(requests, 1);
});

test("a draft changed during generation wins over the pending goal", async t => {
  const reply = Promise.withResolvers();
  const page = await openDemo(t, () => reply.promise);
  await page.locator("#key").fill("offline-fixture");
  const started = page.waitForRequest("https://nano-gpt.com/api/v1/chat/completions");
  await page.locator("#apply").click();
  await started;
  await page.locator("#markdown").fill("# Newer draft\n\nA line\nAnother line");
  reply.resolve(response(diff));
  await page.getByText("Kept your newer edits.", { exact: false }).waitFor();
  assert.equal(await page.frameLocator("#preview").locator("h1").innerText(), "Newer draft");
  assert.ok(await page.locator("#undo").isDisabled());
});

test("stop or replacing a key leaves the file alone even if the provider never responds", async t => {
  for (const action of ["stop", "replace key"]) {
    const reply = Promise.withResolvers();
    const page = await openDemo(t, () => reply.promise);
    await page.setViewportSize({ width: 320, height: 568 });
    const original = await page.locator("#markdown").inputValue();
    assert.ok(await page.locator("#apply").isDisabled());
    await page.locator("#key").fill("offline-fixture");
    const started = page.waitForRequest("https://nano-gpt.com/api/v1/chat/completions");
    const apply = page.locator("#apply");
    await apply.evaluate(button => button.scrollIntoView({ block: "end" }));
    await apply.press("Enter");
    await started;
    const focusedInView = selector => page.locator(selector).evaluate(element => {
      const box = element.getBoundingClientRect();
      return document.activeElement === element && box.top >= 0 && box.bottom <= innerHeight;
    });
    assert.ok(await focusedInView("#stop"));
    if (action === "stop") await page.keyboard.press("Enter");
    else await page.locator("#key").fill("another-key");
    await page.getByText(/Stopped\. No edit applied/).waitFor();
    assert.ok(await focusedInView(action === "stop" ? "#status" : "#key"));
    assert.ok(await page.locator("#apply").isEnabled());
    assert.ok(await page.locator("#undo").isDisabled());
    assert.equal(await page.locator("#markdown").inputValue(), original);
    reply.resolve(response(diff));
  }
});

test("local editing renders Markdown and isolated CSS, and prints the preview frame", async t => {
  const page = await openDemo(t);
  const paper = page.frameLocator("#preview");
  await page.locator("#markdown").fill("# Local draft\n\n1. **One**\n2. *Two*\n\n<aside>literal HTML</aside>");
  assert.equal(await paper.locator("ol li").count(), 2);
  assert.equal(await paper.locator("strong").innerText(), "One");
  assert.equal(await paper.locator("em").innerText(), "Two");
  assert.equal(await paper.locator("aside").count(), 0);
  await page.getByRole("button", { name: "theme.css" }).click();
  await page.locator("#theme").fill("h1 {color: #123456} /* </style> */");
  assert.equal(await paper.locator("h1").evaluate(n => getComputedStyle(n).color), "rgb(18, 52, 86)");
  assert.notEqual(await page.locator("header h1").evaluate(n => getComputedStyle(n).color), "rgb(18, 52, 86)");
  await page.evaluate(() => {
    document.querySelector("iframe").contentWindow.addEventListener("beforeprint", () => {
      document.documentElement.dataset.printedFrame = "yes";
    });
  });
  await page.locator("#print").click();
  await page.waitForFunction(() => document.documentElement.dataset.printedFrame === "yes");
});
