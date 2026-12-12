"use strict";

const markdown = document.getElementById("markdown");
const theme = document.getElementById("theme");
const preview = document.getElementById("preview");
const printButton = document.getElementById("print");
const applyButton = document.getElementById("apply");
const undoButton = document.getElementById("undo");
const stopButton = document.getElementById("stop");
const goalInput = document.getElementById("goal");
const keyInput = document.getElementById("key");
const statusText = document.getElementById("status");
let undoSnapshot = null;
let request = null;
let draftNotice = "";

function updateControls() {
  applyButton.disabled = !!request || !keyInput.value.trim() || !goalInput.value.trim();
  stopButton.hidden = !request;
  undoButton.disabled = !!request || !undoSnapshot;
}
keyInput.addEventListener("input", () => {
  request?.abort("key");
  updateControls();
});
goalInput.addEventListener("input", updateControls);
stopButton.addEventListener("click", () => request?.abort("stop"));
updateControls();

// Only the host creates elements. Résumé text, including raw HTML, stays text.
function appendInline(element, text) {
  const doc = element.ownerDocument;
  const tokens = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s()]+)\)/gi;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    element.append(text.slice(offset, match.index));
    const [, bold, emphasis, code, label, url] = match;
    let node;
    if (url) {
      node = doc.createElement("a");
      node.href = url;
      node.textContent = label;
    } else {
      node = doc.createElement(bold ? "strong" : emphasis ? "em" : "code");
      node.textContent = bold || emphasis || code;
    }
    element.append(node);
    offset = match.index + match[0].length;
  }
  element.append(text.slice(offset));
}

function renderMarkdown(doc, source) {
  const fragment = doc.createDocumentFragment();
  let block = null;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      block = null;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const node = doc.createElement("h" + heading[1].length);
      appendInline(node, heading[2]);
      fragment.append(node);
      block = null;
      continue;
    }
    const item = /^(?:[-+*]|(\d+)\.)\s+(.*)$/.exec(line);
    if (item) {
      const tag = item[1] ? "ol" : "ul";
      if (block?.localName !== tag) {
        block = doc.createElement(tag);
        if (item[1]) block.start = Number(item[1]);
        fragment.append(block);
      }
      const li = doc.createElement("li");
      appendInline(li, item[2]);
      block.append(li);
      continue;
    }
    if (block?.localName !== "p") {
      block = doc.createElement("p");
      fragment.append(block);
    } else {
      block.append(" ");
    }
    appendInline(block, line);
  }
  return fragment;
}

function renderPreview() {
  const doc = preview.contentDocument;
  if (!doc?.getElementById("paper")) return;
  doc.getElementById("paper").replaceChildren(renderMarkdown(doc, markdown.value));
  doc.getElementById("stylesheet").textContent = theme.value;
}

preview.addEventListener("load", () => {
  renderPreview();
  // Preserve PDF link annotations while keeping the live document in the frame.
  preview.contentDocument.addEventListener("click", event => {
    if (event.target.closest("a")) event.preventDefault();
  });
  printButton.disabled = false;
});
preview.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Résumé</title><style>body { overflow-wrap: anywhere; }</style><style id="stylesheet"></style>
</head><body><main id="paper"></main></body></html>`;
printButton.addEventListener("click", () => preview.contentWindow.print());

for (const button of document.querySelectorAll(".files button")) {
  button.addEventListener("click", () => {
    for (const other of document.querySelectorAll(".files button")) {
      const selected = other === button;
      other.setAttribute("aria-pressed", String(selected));
      document.getElementById(other.getAttribute("aria-controls")).hidden = !selected;
    }
  });
}

for (const editor of [markdown, theme]) {
  editor.addEventListener("input", () => {
    request?.abort("edit");
    if (undoSnapshot) draftNotice = "Manual edits cleared Undo goal.";
    undoSnapshot = null;
    undoButton.disabled = true;
    statusText.textContent = draftNotice;
    renderPreview();
  });
}

function showFiles(files) {
  markdown.value = files["resume.md"];
  theme.value = files["theme.css"];
  renderPreview();
}

undoButton.addEventListener("click", () => {
  if (!undoSnapshot || request) return;
  showFiles(undoSnapshot);
  undoSnapshot = null;
  undoButton.disabled = true;
  statusText.textContent = "Restored both files.";
});

async function applyGoal(event) {
  event.preventDefault();
  const goal = goalInput.value.trim();
  const apiKey = keyInput.value.trim();
  if (request || !apiKey || !goal) return;

  const before = { "resume.md": markdown.value, "theme.css": theme.value };
  draftNotice = "";
  request = new AbortController();
  const { signal } = request;
  const options = { apiKey, model: "xiaomi/mimo-v2.6-flash", signal };
  updateControls();
  statusText.textContent = "Generating a diff…";
  try {
    const engine = await import("https://esm.sh/patchling@0.3.3").catch(() => {
      throw new Error("Patchling could not load. Keep editing locally or reconnect to esm.sh and reload.");
    });
    signal.throwIfAborted();
    const diff = await engine.generateDiff(engine.buildEnvironment(before), goal, {
      ...options,
      prepend: "Edit only resume.md and theme.css. Preserve the candidate's facts. " +
        "The renderer supports headings, paragraphs, lists, bold, italics, inline code, and links.\n"
    });
    signal.throwIfAborted();
    const patches = engine.parseDiffPerFile(diff);
    if (!patches.length) {
      statusText.textContent = "No applicable changes. Try a more specific goal.";
      return;
    }
    if (patches.some(([path]) => !Object.hasOwn(before, path))) {
      throw new Error("The goal can only edit resume.md and theme.css.");
    }
    statusText.textContent = "Applying the diff…";
    const after = await engine.smartapply(diff, before, options);
    signal.throwIfAborted();
    const paths = Object.keys(before);
    if (paths.some(path => typeof after[path] !== "string") || Object.keys(after).length !== paths.length) {
      throw new Error("The goal must keep both files.");
    }
    const changed = paths.filter(path => before[path] !== after[path]);
    if (!changed.length) {
      statusText.textContent = "Both files are already up to date.";
      return;
    }
    undoSnapshot = before;
    showFiles(after);
    statusText.textContent = "Updated " + changed.join(" and ") + ".";
  } catch (error) {
    if (signal.reason === "edit") {
      draftNotice = "Kept your newer edits. Apply the goal again to use them.";
      statusText.textContent = draftNotice;
    }
    else if (signal.aborted) statusText.textContent = (signal.reason === "key" ? "Key changed. " : "") +
      "Stopped. No edit applied. A request already sent may still be billed.";
    else statusText.textContent = "Could not apply the goal. " + error.message;
  } finally {
    request = null;
    updateControls();
  }
}

document.getElementById("request").addEventListener("submit", applyGoal);
