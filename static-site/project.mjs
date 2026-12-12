import { buildEnvironment, generateDiff, parseDiffPerFile, smartapply } from "patchling";
import { strToU8, zipSync } from "fflate";

export const sampleGoal = "Add a pricing page linked from the nav";
const model = "xiaomi/mimo-v2.6-flash";
const baseUrl = "https://nano-gpt.com/api/v1";

export function checkName(name) {
  if (!/^[a-z0-9][a-z0-9_-]*\.(?:html|css|json)$/.test(name) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)) {
    throw new Error(`Unsupported site filename: ${name}`);
  }
}

export function checkSite(files) {
  if (!Object.hasOwn(files, "index.html")) throw new Error("The site needs index.html.");
  for (const [name, content] of Object.entries(files)) {
    checkName(name);
    if (name.endsWith(".json")) {
      let data;
      try { data = JSON.parse(content); }
      catch { throw new Error(`Invalid JSON in ${name}.`); }
      if (name !== "site.json") continue;
      if (!Array.isArray(data?.pages)) throw new Error("site.json needs a pages array.");
      for (const [i, page] of data.pages.entries()) {
        if (typeof page?.file !== "string" || !page.file.endsWith(".html")) {
          throw new Error(`Page ${i + 1} in site.json needs an HTML filename.`);
        }
        if (!Object.hasOwn(files, page.file)) throw new Error(`site.json refers to a missing page, ${page.file}.`);
      }
    }
  }
}

export async function generateSiteDiff(files, goal, apiKey, signal) {
  return generateDiff(buildEnvironment(files), goal, {
    apiKey, model, baseUrl, signal,
    prepend: "Edit this static site. Use flat lowercase HTML, CSS and JSON filenames. " +
      "Keep index.html, relative links, shared navigation and site.json's page list in sync. " +
      "Use semantic HTML and local stylesheets. The preview supports no scripts or remote assets.",
  });
}

export async function applySiteDiff(files, diff) {
  const patches = parseDiffPerFile(diff);
  if (!patches.length) throw new Error("No file patches found.");
  for (const [name] of patches) checkName(name);
  const next = await smartapply(diff, files, {
    callLlmForApply: (path) => { throw new Error(`Patch did not apply cleanly to ${path}.`); },
  });
  checkSite(next);
  const changes = [];
  for (const name of new Set([...Object.keys(files), ...Object.keys(next)])) {
    if (files[name] === next[name]) continue;
    const action = !Object.hasOwn(next, name) ? "Deleted" : Object.hasOwn(files, name) ? "Updated" : "Added";
    changes.push({ name, action });
  }
  if (!changes.length) throw new Error("The patch made no changes.");
  return { files: next, changes };
}

export function zipSite(files) {
  checkSite(files);
  const entries = Object.fromEntries(Object.entries(files).map(([name, source]) => [name, strToU8(source)]));
  return zipSync(entries);
}
