import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { applySiteDiff, checkName, zipSite } from "./project.mjs";

const load = path => readFile(new URL(path, import.meta.url), "utf8");
const seed = {};
for (const name of ["index.html", "editions.html", "studio.html", "style.css", "site.json"]) {
  seed[name] = await load("seed/" + name);
}
const diff = await load("pricing.diff");

test("the pricing patch adds one page, updates the other three and their JSON index, and round-trips through ZIP", async () => {
  const { files, changes } = await applySiteDiff(seed, diff);
  assert.equal(changes.length, 5);
  assert.deepEqual(changes.filter(c => c.action === "Added"), [{ name: "pricing.html", action: "Added" }]);
  assert.equal(Object.hasOwn(seed, "pricing.html"), false);
  assert.equal(files["style.css"], seed["style.css"]);
  for (const site of [seed, files]) {
    const expected = Object.keys(site).filter(name => name.endsWith(".html")).sort();
    assert.deepEqual(JSON.parse(site["site.json"]).pages.map(p => p.file).sort(), expected);
    for (const page of expected) {
      const nav = site[page].match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1];
      assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map(m => m[1]).sort(), expected);
    }
    const restored = Object.fromEntries(Object.entries(unzipSync(zipSite(site))).map(([name, bytes]) => [name, strFromU8(bytes)]));
    assert.deepEqual(restored, site);
  }
});

test("unsafe paths, invalid JSON and patches that cannot apply leave the project intact", async () => {
  for (const name of ["../index.html", "/index.html", "AUX.html", "con.css", "a\\b.html", "test.js", "__proto__"]) {
    assert.throws(() => checkName(name));
    assert.throws(() => zipSite({ ...seed, [name]: "" }));
  }
  await assert.rejects(applySiteDiff(seed, diff.replaceAll("pricing.html", "../bad.html")), /filename/);
  await assert.rejects(applySiteDiff(seed, "--- a/site.json\n+++ b/site.json\n@@ -1 +1 @@\n-{\n+broken\n"), /Invalid JSON/);
  await assert.rejects(applySiteDiff(seed, "--- a/index.html\n+++ b/index.html\n@@ -1 +1 @@\n-missing source\n+new\n"), /did not apply cleanly/);
  assert.equal(seed["index.html"], await load("seed/index.html"));
});

test("a broken page list cannot silently reach the preview or ZIP", async () => {
  const broken = seed["site.json"].replace("index.html", "missing.html");
  assert.throws(() => zipSite({ ...seed, "site.json": broken }), /missing\.html/);
  assert.throws(() => zipSite({ ...seed, "site.json": "null" }), /pages array/);
  assert.throws(() => zipSite({ ...seed, "site.json": '{"pages":[null]}' }), /Page 1/);
  await assert.rejects(applySiteDiff(seed, [
    "--- a/site.json", "+++ b/site.json", "@@ -5 +5 @@",
    '-      "file": "index.html",', '+      "file": "missing.html",', ""
  ].join("\n")), /missing\.html/);
});
