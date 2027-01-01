/** Switches between the versions of a finished run and shows its patch. */
const frame = document.querySelector('iframe');
const versions = [...document.querySelectorAll('button[data-page]')];
for (const button of versions) {
  button.onclick = () => {
    frame.src = button.dataset.page;
    for (const other of versions) other.setAttribute('aria-pressed', String(other === button));
  };
}

const full = document.querySelector('button.full');
full.hidden = !document.fullscreenEnabled;
full.onclick = () => frame.requestFullscreen().then(() => frame.focus(), () => {});

const patch = document.querySelector('details[data-patch]');
patch.addEventListener('toggle', async () => {
  const text = patch.querySelector('pre');
  if (!patch.open || text.textContent) return;
  try {
    const reply = await fetch(patch.dataset.patch);
    if (!reply.ok) throw new Error();
    text.textContent = await reply.text();
  } catch {
    text.textContent = 'The patch could not be loaded. Close this and open it to try again.';
    patch.addEventListener('toggle', () => { text.textContent = ''; }, { once: true });
  }
});
