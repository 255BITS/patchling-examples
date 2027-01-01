// The part of the check that a web page can do by itself. Every version is opened in
// a frame outside the view, 1200 and 390 px wide. Colours are read from the styles.
const axeUrl = 'https://cdn.jsdelivr.net/npm/axe-core@4.14.1/axe.min.js';
const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const sample = new URL('sample/', import.meta.url).href;

// Colours are [red, green, blue, alpha], as getComputedStyle writes them.
const numbers = text => { const [r, g, b, a = 1] = text.match(/[\d.]+/g).map(Number); return [r, g, b, a]; };
const over = ([r, g, b, a], under) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a)).concat(1);
const linear = v => v > 10 ? ((v / 255 + .055) / 1.055) ** 2.4 : v / 3294.6;
const light = ([r, g, b]) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b) + .05;
export const contrast = (a, b) => Math.max(light(a) / light(b), light(b) / light(a));
/** How many steps of 255 the red, green or blue of two colours differ. */
export const far = (a, b) => Math.max(...[0, 1, 2].map(i => Math.abs(a[i] - b[i])));
const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const styleOf = e => e.ownerDocument.defaultView.getComputedStyle(e);
/** The colour that an element stands on. */
const behind = e => e ? over(numbers(styleOf(e).backgroundColor), behind(e.parentElement)) : [255, 255, 255, 1];
// How a word is drawn, and what lies over it. A filter or an opacity around an element changes the element too.
const letters = css => ({ 'font family': css.fontFamily, 'font size': css.fontSize, 'font weight': css.fontWeight, 'font style': css.fontStyle, 'text shadow': css.textShadow });
const upwards = (e, name) => e ? [styleOf(e)[name], ...upwards(e.parentElement, name)] : [];
const veil = e => ({ filter: upwards(e, 'filter').filter(f => f !== 'none').join(' ') || 'none', opacity: +upwards(e, 'opacity').reduce((a, b) => a * b, 1).toFixed(2) });
const middle = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** Loads a version of the project into a new frame, as one document with its style sheet inside. */
export function load(frame, files) {
  const doc = new DOMParser().parseFromString(files['index.html'], 'text/html');
  for (const link of doc.querySelectorAll('link[rel=stylesheet]')) {
    const style = doc.createElement('style');
    style.textContent = files[link.getAttribute('href')];
    link.replaceWith(style);
  }
  for (const image of doc.images) image.setAttribute('src', sample + image.getAttribute('src'));
  // A blob has an address of its own, so links such as #lamps stay inside the frame.
  const url = URL.createObjectURL(new Blob(['<!doctype html>', doc.documentElement.outerHTML], { type: 'text/html' }));
  frame.src = url;
  return new Promise(resolve => frame.addEventListener('load', () => { URL.revokeObjectURL(url); resolve(); }, { once: true }));
}

/** Everything that can be seen on a page with its place and colour, and everything a mouse can use. */
function look(doc) {
  const place = ({ x, y, width, height }) => ({ x: x + doc.defaultView.scrollX, y: y + doc.defaultView.scrollY, width, height });
  const visible = (e, box) => box.width > 2 && box.height > 2 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const seen = [], areas = [], fields = [], texts = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node; node = texts.nextNode();) {
    const e = node.parentElement;
    if (e.closest('script, style, option')) continue;
    for (const word of node.data.matchAll(/\S+/g)) {
      const range = doc.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const box = range.getBoundingClientRect();
      if (visible(e, box)) seen.push({ what: word[0], colour: numbers(styleOf(e).color), drawn: { ...letters(styleOf(e)), ...veil(e) }, ...place(box) });
    }
  }
  for (const e of doc.querySelectorAll('body, body *')) {
    const box = e.getBoundingClientRect();
    if (!visible(e, box)) continue;
    const css = styleOf(e), field = e.matches('input, select, textarea');
    const name = e.getAttribute('src') ?? `the ${e.localName} ${e.name ?? ''}`.trim();
    if (field || e.matches('img, svg')) seen.push({ what: name, ...field && { colour: numbers(css.color) }, drawn: { ...field && letters(css), ...veil(e) }, ...place(box) });
    // Buttons and form fields have to change their colours. Nothing else has to.
    const soft = field || css.cursor === 'pointer', edges = [];
    const add = (what, colour) => colour[3] && areas.push({ what, colour, soft, of: e.cloneNode().outerHTML.replace(/<\/.*/, ''), ...place(box) });
    add('background', numbers(css.backgroundColor));
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(css[`border${side}Width`])) {
      edges.push(numbers(css[`border${side}Color`]));
      add(side.toLowerCase() + ' edge', edges.at(-1));
    }
    if (field) {
      const outside = behind(e.parentElement), inside = behind(e);
      const sides = edges.length === 4 ? edges : [...edges, inside];
      fields.push({ what: name, ratio: Math.min(...sides.map(edge => Math.max(contrast(over(edge, inside), outside), contrast(inside, outside)))) });
    }
  }
  const usable = [...doc.querySelectorAll('a[href], button, input, select, textarea, [onclick]')].map(e => {
    let from = e;
    while (!from.getBoundingClientRect().width) from = from.parentElement;
    const text = (e.innerText || e.textContent).trim();
    return { text, name: text || e.name || e.className, closed: from !== e, ...place(from.getBoundingClientRect()) };
  });
  return { seen, areas, fields, usable };
}

/** Compares two looks. Returns what is wrong, and the largest move and colour change it met. */
export function compare(old, now) {
  const gone = [], moved = [], redrawn = [], changed = [], left = Map.groupBy(now.seen, item => item.what);
  let move = 0, change = 0;
  for (const item of old.seen) {
    const same = left.get(item.what);
    if (!same?.length) { gone.push(item.what); continue; }
    const match = same.reduce((a, b) => away(b, item) < away(a, item) ? b : a), way = away(match, item);
    same.splice(same.indexOf(match), 1);
    move = Math.max(move, way);
    if (way > 4) moved.push(`"${item.what}" by ${Math.round(way)} px`);
    else for (const key in item.drawn) if (item.drawn[key] !== match.drawn[key]) redrawn.push(`the ${key} of "${item.what}" was ${item.drawn[key]} and is ${match.drawn[key]}`);
    const off = item.colour ? far(item.colour, match.colour) : 0;
    change = Math.max(change, off);
    if (off > 110) changed.push(`"${item.what}" by ${Math.round(off)}`);
  }
  const rest = new Set(now.areas);
  // Areas are found by their place, so this says nothing useful once things have moved.
  if (!moved.length && !gone.length) for (const area of old.areas) {
    const same = [...rest].filter(a => a.what === area.what && away(a, area) <= 4 && Math.abs(a.width - area.width) <= 4 && Math.abs(a.height - area.height) <= 4);
    if (!same.length) { changed.push(`the ${area.what} of ${area.of} is gone`); continue; }
    const match = same.reduce((a, b) => far(b.colour, area.colour) < far(a.colour, area.colour) ? b : a), off = far(match.colour, area.colour);
    rest.delete(match);
    change = Math.max(change, off);
    if (off > (area.soft ? 110 : 15)) changed.push(`the ${area.what} of ${area.of} by ${Math.round(off)}`);
  }
  if (!moved.length && !gone.length) for (const area of rest) changed.push(`the ${area.what} of ${area.of} is new`);
  const problems = [];
  if (gone.length) problems.push(`these are no longer visible: ${gone.slice(0, 15).join(' ')}`);
  if (moved.length) problems.push(`${moved.length} words and pictures moved more than 4 px. The first ones: ${moved.slice(0, 4).join(', ')}`);
  if (redrawn.length) problems.push(`words, pictures or form fields are drawn in another way than in the first version, in ${redrawn.length} ${redrawn.length === 1 ? 'place' : 'places'}. The first ones: ${redrawn.slice(0, 4).join(', ')}`);
  if (changed.length) problems.push(`the colours differ too much from the first version, in steps of 255 for red, green or blue. Words, buttons and form fields may change by 110, all else by 15: ${changed.slice(0, 6).join(', ')}`);
  return { problems, move, change };
}

/** Gives the focus to one element after another, in the order of the Tab key. The caller takes the focus back. */
function walk(doc, usable) {
  const reached = [];
  for (const e of doc.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')) {
    if (e.tabIndex < 0) continue;
    e.focus({ preventScroll: true, focusVisible: true });
    // A link in a closed menu cannot take the focus.
    if (doc.activeElement !== e) continue;
    if (!doc.hasFocus()) return null;
    const box = e.getBoundingClientRect(), text = e.innerText.trim(), css = styleOf(e), around = behind(e.parentElement), under = behind(e);
    const way = u => away(middle(u), middle(box)), free = usable.filter(u => !reached.some(r => r.target === u)).sort((a, b) => way(a) - way(b));
    reached.push({
      name: text || e.ariaLabel || e.name || e.className,
      // The same words, or failing that the same place.
      target: free.find(u => u.text && u.text === text) ?? free.find(u => !u.closed && way(u) < (u.text ? 12 : 120)),
      words: contrast(over(numbers(css.color), under), under),
      ring: css.outlineStyle === 'none' || !parseFloat(css.outlineWidth) ? 1 : contrast(over(numbers(css.outlineColor), around), around),
    });
  }
  return reached;
}

async function open(files, width, work) {
  const frame = document.createElement('iframe');
  frame.className = 'measure';
  frame.tabIndex = -1;
  frame.ariaHidden = 'true';
  frame.style.width = width + 'px';
  const loaded = load(frame, files);
  document.body.append(frame);
  try {
    await loaded;
    frame.style.height = frame.contentDocument.documentElement.scrollHeight + 'px';
    return await work(frame.contentDocument, frame.contentWindow);
  } finally { frame.remove(); }
}

/** Loads axe-core and looks at the first version. Returns check(files), which resolves to { done, problems, report }. */
export async function prepare(files) {
  const response = await fetch(axeUrl).catch(() => null);
  if (!response?.ok) throw new Error('Could not load axe-core. Check your connection and try again.');
  const axe = await response.text(), first = new Map();
  for (const width of [1200, 390]) first.set(width, await open(files, width, doc => ({
    ...look(doc),
    buttons: [...doc.querySelectorAll('.card')].map(card => ({ lamp: card.querySelector('h5').innerText, ...middle(card.querySelector('.buy').getBoundingClientRect()) })),
  })));

  return async candidate => {
    const problems = [], told = new Set(), once = (key, text) => { if (!told.has(key)) problems.push(text); told.add(key); };
    const short = node => node.html.replaceAll(sample, '').replace(/\s+/g, ' ').slice(0, 90);
    let read = '', stops = 0, menu = 0, move = 0, change = 0;
    for (const [width, old] of first) await open(candidate, width, async (doc, win) => {
      const wide = `At ${width} px wide `;
      // A picture that is missing keeps its place, so nothing else would notice.
      for (const image of doc.images) {
        // One that waits for the visitor to scroll would never load in this frame.
        if (image.loading === 'lazy') image.loading = 'eager';
        await image.decode().catch(() => once('picture ' + image.src, `The picture ${image.getAttribute('src').replace(sample, '')} does not load.`));
      }
      // 1. What axe-core finds. Each thing is told once.
      const script = doc.createElement('script');
      script.textContent = axe;
      doc.head.append(script);
      script.remove();
      const found = await win.axe.run(doc, { runOnly: rules });
      for (const { id, help, nodes } of [...found.violations, ...found.incomplete.filter(r => r.id === 'color-contrast')]) {
        if (id !== 'color-contrast') { once(id, `${id}: ${help}. Found ${nodes.length}: ${nodes.slice(0, 6).map(short).join('  |  ')}`); continue; }
        for (const node of nodes) {
          const d = node.any[0].data;
          once(id + node.target, `${width < 1200 ? wide : ''}${id}: ${d.contrastRatio ? `${d.contrastRatio}, needs ${d.expectedContrastRatio} (${d.fgColor} on ${d.bgColor})` : `cannot be measured, ${d.messageKey}`} at ${short(node)}`);
        }
      }
      // 2. The same words, pictures, fonts and colours in the same places.
      const now = look(doc), result = compare(old, now);
      for (const text of result.problems) problems.push((wide + text).replaceAll(sample, ''));
      move = Math.max(move, result.move);
      change = Math.max(change, result.change);
      for (const { what, ratio } of now.fields) if (ratio < 3) once('edge ' + what, `The edge of ${what} is hard to see: ${ratio.toFixed(2)} to 1 against what is around it, and 3 to 1 is needed.`);
      if (width < 1200) return;
      // 3. Everything a mouse can use must take the focus and show it. All in one go, so the visitor keeps the focus.
      const had = document.activeElement, reached = walk(doc, old.usable);
      had.focus({ preventScroll: true });
      if (reached) {
        const never = old.usable.filter(u => !reached.some(r => r.target === u)), blind = reached.filter(r => r.ring < 3);
        // axe-core looks while the menu is closed. The focus opens it, so its links are measured here.
        const links = reached.filter(r => r.target?.closed), pale = links.filter(r => r.words < 4.5);
        stops = reached.length;
        menu = Math.min(...links.map(r => r.words));
        if (never.length) problems.push(`The focus never reaches: ${never.map(u => `"${u.name}"${u.closed ? ' in the closed menu' : ''}`).join(', ')}.`);
        if (blind.length) problems.push(`The focus cannot be seen well enough on ${blind.length} of ${stops} elements. Contrast of the line around them, where 3 to 1 is needed: ${blind.slice(0, 6).map(b => `"${b.name}" ${b.ring.toFixed(1)}`).join(', ')}`);
        if (pale.length) problems.push(`These links are hard to read when the focus opens the menu: ${pale.map(r => `"${r.name}" ${r.words.toFixed(1)} to 1`).join(', ')}. 4.5 to 1 is needed.`);
      } else problems.push('The focus was not measured, because this window was not in front. Run it again and stay on the page.');
      // 4. Nothing may be hidden from screen readers, and a photo needs words. A person still reads them.
      for (const e of doc.querySelectorAll('[aria-hidden=true], [inert], [role=none], [role=presentation]')) {
        if (e.innerText?.trim() || e.matches('a, button, input, select') || e.querySelector('a, button, input, select, img') || e.matches('img') && e.height > 50) problems.push(`This is hidden from screen readers: ${short({ html: e.outerHTML })}`);
      }
      const photos = [...doc.images].filter(e => e.height > 50).map(e => [e.getAttribute('src').replace(sample, ''), e.getAttribute('alt')]);
      for (const [src, alt] of photos) if (alt !== null && (alt.trim().split(/\s+/).length < 3 || /\.svg|^(image|photo|picture) of\b/i.test(alt))) problems.push(`The photo ${src} is described as "${alt}". That does not say what it shows.`);
      read = photos.map(([src, alt]) => `- ${src}: ${alt}`).concat([...doc.querySelectorAll('[aria-label], input, select')].map(e => `- ${e.localName} ${e.name || e.className}: ${e.ariaLabel ?? e.labels?.[0]?.innerText}`)).join('\n');
      // 5. A click in the middle of each basket button must put its lamp in the basket line. This changes the page, so it comes last.
      const basket = () => doc.getElementById('basket')?.innerText ?? '';
      for (const { lamp, x, y } of old.buttons) {
        const before = basket();
        doc.elementFromPoint(x, y)?.click?.();
        if (basket() === before || !basket().includes(lamp)) problems.push(`A click on the basket button of the ${lamp} does not put it in the basket line. The line says "${basket()}"`);
      }
    });
    return { done: !problems.length, problems, report: problems.map(text => '- ' + text).join('\n') || `Measured in this browser, 1200 and 390 px wide:
- axe-core finds nothing, and every word that can be seen has the contrast it needs.
- No word or picture moved more than 4 px. The largest move is ${move.toFixed(1)} px.
- No colour changed too much. The largest change is ${Math.round(change)} of 255 steps.
- Words and form fields keep their font, size, weight, slant and shadow. Filters and opacity are the same on words, pictures and form fields.
- Every picture loads.
- Every form field has an edge of 3 to 1 or more.
Measured at 1200 px only:
- The focus reaches everything a mouse can use, and a line of 3 to 1 or more shows it on all ${stops} elements.
- The focus opens the menu, and its links have a contrast of ${menu.toFixed(1)} to 1 or more.
- A click by script on each of the ${first.get(1200).buttons.length} basket buttons puts that lamp in the basket line.
A person should still read these descriptions and names:
${read}` };
  };
}
