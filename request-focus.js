// Show the same prompt in every demo with a saved account. The page handles
// valid keys, including any project-specific work that needs to stop.
{
  const field = document.getElementById("keyinput");
  const save = document.getElementById("keysave");
  const note = document.getElementById("authnote");
  if (field && save && note) {
    const prompt = "Paste a key first.";
    function clearPrompt() {
      if (note.textContent === prompt) note.textContent = "";
    }
    field.addEventListener("input", clearPrompt);
    field.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.isComposing) clearPrompt();
    });
    save.addEventListener("click", () => {
      if (field.value.trim()) return;
      field.value = "";
      note.textContent = prompt;
      field.focus();
    });
  }
}

// The same Stop buttons are revealed for streaming, filtering and image requests.
// Observe their enabled state so keyboard behavior follows the actual request.
for (const stop of document.querySelectorAll("button[data-request-status]")) {
  const available = () => !stop.hidden && !stop.disabled;
  let pending = available();
  let focused = false;
  stop.addEventListener("focus", () => { focused = true; });
  stop.addEventListener("blur", () => {
    // Hiding or disabling a focused control can blur it before the observer runs.
    if (available()) focused = false;
  });

  function reveal(element) {
    element.focus({ preventScroll: true });
    const bounds = element.getBoundingClientRect();
    if (bounds.top < 48 || bounds.bottom > window.innerHeight - 96) {
      element.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }

  new MutationObserver(() => {
    if (pending === available()) return;
    pending = available();
    const current = document.activeElement;
    if (pending) {
      // Leave the caret alone during automatic renders or a new chat draft.
      if (current === document.body || current.matches(":disabled") || current.closest("[hidden]") ||
          current.id === stop.dataset.requestField) reveal(stop);
    } else {
      if (focused && (current === stop || current === document.body)) {
        const status = stop.dataset.requestStatus.split(" ")
          .map(id => document.getElementById(id))
          .find(node => node?.textContent.trim() && node.getClientRects().length);
        if (status) {
          status.tabIndex = -1;
          reveal(status);
        }
      }
      focused = false;
    }
  }).observe(stop, { attributes: true, attributeFilter: ["hidden", "disabled"] });
}
