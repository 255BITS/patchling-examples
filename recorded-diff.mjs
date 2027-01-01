// Shared by the pages that run recorded diffs: safe-migration, accessible-page and row-guard.
import { smartapply } from 'patchling';

/** Reads a text file. The path counts from base, which is the import.meta.url of the page's script. */
export async function readText(path, base) {
  const response = await fetch(new URL(path, base)).catch(() => null);
  if (!response?.ok) throw Object.assign(new Error(`Could not load ${path}.`), { path });
  return response.text();
}

/** Applies a diff without a model. When a part does not fit, this throws misfit and the path, and sends nothing. */
export const applyRecorded = (diff, files, misfit) => smartapply(diff, files, {
  callLlmForApply(path) { throw new Error(`${misfit} ${path}.`); },
});

/** Makes a span for each line of a diff, with the class hdr, add, del or none. */
export const diffLines = diff => diff.split(/(?<=\n)/).map(line => {
  const span = document.createElement('span');
  span.textContent = line;
  span.className = /^(diff |--- (a\/|\/dev\/null)|\+\+\+ (b\/|\/dev\/null)|@@)/.test(line) ? 'hdr' : line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : '';
  return span;
});
