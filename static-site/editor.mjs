import { applySiteDiff, generateSiteDiff, sampleGoal, zipSite } from "./project.mjs";
import { previewSite } from "./preview.mjs";

const byId = id => document.getElementById(id);
let files;
let selected = "index.html";
let view = "preview";
let undo;
let request = null;
let customGoal = "";

async function readAsset(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`Could not load ${path}.`);
  return response.text();
}

function renderControls() {
  const custom = byId("mode").value === "custom";
  const busy = !!request;
  const hasPricing = files && Object.hasOwn(files, "pricing.html");
  const canGenerate = byId("key").value.trim() && byId("goal").value.trim();
  byId("run").disabled = !files || busy || (custom ? !canGenerate : hasPricing);
  byId("mode").disabled = byId("goal").disabled = byId("key").disabled = busy;
  byId("run").textContent = busy ? (custom ? "Generating…" : "Applying…") : custom ? "Generate & apply" : "Apply sample";
  byId("stop").hidden = !busy || !custom;
  byId("sample-note").textContent = !hasPricing ? "Try a saved patch with no model call."
    : undo && !Object.hasOwn(undo.files, "pricing.html")
      ? "Pricing page added. Try its links or choose Undo patch to run the sample again."
      : "This site already has pricing.html. Choose Custom goal to keep editing.";
  byId("undo").disabled = !undo || busy;
  byId("export").disabled = !files || busy;
}

function selectFile(name) {
  selected = name;
  if (!name.endsWith(".html")) view = "source";
  const isPreview = view === "preview";
  for (const btn of byId("files").querySelectorAll("button")) {
    if (btn.textContent === name) btn.setAttribute("aria-current", "true");
    else btn.removeAttribute("aria-current");
  }
  byId("filename").textContent = name;
  byId("preview").disabled = !name.endsWith(".html");
  byId("preview").setAttribute("aria-pressed", isPreview);
  byId("source").setAttribute("aria-pressed", !isPreview);
  byId("editor").hidden = isPreview;
  byId("frame").hidden = !isPreview;
  byId("edit-note").hidden = isPreview || !undo;
  byId("editor").value = files[name];
  if (isPreview) previewSite(byId("frame").contentDocument, files, name, selectFile);
}

function renderFileList() {
  let pages;
  try { pages = JSON.parse(files["site.json"]).pages; } catch { /* A manual JSON edit may be incomplete. */ }
  const titles = new Map();
  for (const page of Array.isArray(pages) ? pages : []) {
    if (typeof page?.file === "string" && Object.hasOwn(files, page.file) && typeof page.label === "string") titles.set(page.file, page.label);
  }
  const list = byId("files");
  list.replaceChildren();
  for (const name of new Set([...titles.keys(), ...Object.keys(files)])) {
    const button = document.createElement("button");
    button.textContent = name;
    if (name === selected) button.setAttribute("aria-current", "true");
    if (titles.has(name)) button.title = titles.get(name);
    button.addEventListener("click", () => selectFile(name));
    const li = document.createElement("li");
    li.append(button);
    list.append(li);
  }
}

function renderProject() {
  renderFileList();
  selectFile(Object.hasOwn(files, selected) ? selected : "index.html");
  renderControls();
}

function clearResult(message) {
  byId("status").textContent = message;
  byId("patch").hidden = true;
  byId("diff").textContent = "";
  byId("changes").replaceChildren();
}

byId("mode").onchange = () => {
  const custom = byId("mode").value === "custom";
  if (!custom && !byId("goal").readOnly) customGoal = byId("goal").value;
  byId("goal").value = custom ? customGoal : sampleGoal;
  byId("goal").placeholder = "Describe a change to the site";
  byId("goal").readOnly = !custom;
  byId("account").hidden = !custom;
  byId("sample-note").hidden = custom;
  renderControls();
};
byId("key").oninput = byId("goal").oninput = renderControls;
byId("mode").onchange();
byId("preview").onclick = () => { if (files) { view = "preview"; selectFile(selected); } };
byId("source").onclick = () => { if (files) { view = "source"; selectFile(selected); } };
byId("editor").oninput = () => {
  if (!files || byId("editor").value === files[selected]) return;
  request?.abort();
  files = { ...files, [selected]: byId("editor").value };
  undo = null;
  byId("edit-note").hidden = true;
  if (selected === "site.json") renderFileList();
  clearResult(`Edited ${selected} in memory.`);
  renderControls();
};

byId("stop").onclick = () => request?.abort();
byId("run").onclick = async () => {
  if (byId("run").disabled) return;
  const before = files;
  const previous = { files, selected, view };
  const isSample = byId("mode").value === "sample";
  request = new AbortController();
  renderControls();
  clearResult(isSample ? "Applying the saved patch…" : "Generating a patch…");
  try {
    const diff = isSample ? await readAsset("pricing.diff")
      : await generateSiteDiff(before, byId("goal").value.trim(), byId("key").value.trim(), request.signal);
    request.signal.throwIfAborted();
    byId("diff").textContent = diff;
    byId("patch").hidden = !diff;
    const result = await applySiteDiff(before, diff);
    request.signal.throwIfAborted();
    undo = previous;
    files = result.files;
    const added = result.changes.find(change => change.action === "Added" && change.name.endsWith(".html"));
    if (added) { selected = added.name; view = "preview"; }
    renderProject();
    for (const { name, action } of result.changes) {
      const item = document.createElement("li");
      item.textContent = `${action} ${name}`;
      byId("changes").append(item);
    }
    const count = result.changes.length;
    byId("status").textContent = `Applied patch to ${count} ${count === 1 ? "file" : "files"}.`;
  } catch (error) {
    if (files !== before) clearResult("Site changed during this run. Kept your newer edits.");
    else if (request.signal.aborted) clearResult("Stopped. No patch applied. A request already sent may still be billed.");
    else byId("status").textContent = error.message;
  } finally {
    request = null;
    renderControls();
  }
};

byId("undo").onclick = () => {
  if (request || !undo) return;
  ({ files, selected, view } = undo);
  undo = null;
  clearResult("Restored the site from before the patch.");
  renderProject();
};
byId("export").onclick = () => {
  try {
    const url = URL.createObjectURL(new Blob([zipSite(files)], { type: "application/zip" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fold-press-site.zip";
    link.click();
    byId("status").textContent = "Prepared fold-press-site.zip with " + Object.keys(files).length + " files.";
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    byId("status").textContent = error.message;
  }
};

try {
  const frame = byId("frame");
  if (!frame.contentDocument?.querySelector("meta[http-equiv]")) {
    await new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
  }
  const manifest = await readAsset("seed/site.json");
  const paths = [...JSON.parse(manifest).pages.map(page => page.file), "style.css"];
  const entries = await Promise.all(paths.map(async name => [name, await readAsset(`seed/${name}`)]));
  files = { ...Object.fromEntries(entries), "site.json": manifest };
  clearResult("Ready to edit.");
  renderProject();
} catch (error) {
  clearResult(error.message);
}
