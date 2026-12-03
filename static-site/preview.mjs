// Parse source in an inert template. Only passive markup reaches the scriptless
// iframe. Its CSP also blocks network requests from the site's own CSS.
const elements = new Set(("a abbr address article aside b blockquote br caption cite code dd details div dl dt em " +
  "figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i li main mark nav ol p pre section small span " +
  "strong style sub summary sup table tbody td th thead time tr ul").split(" "));
const attributes = ["class", "id", "lang", "title", "style", "aria-label", "aria-current", "aria-hidden"];

export function previewSite(doc, files, page, openFile) {
  const template = doc.createElement("template");
  template.innerHTML = files[page];
  const source = template.content;
  doc.title = source.querySelector("title")?.textContent || page;
  for (const previous of doc.head.querySelectorAll("style")) previous.remove();
  for (const link of source.querySelectorAll('link[rel~="stylesheet"][href]')) {
    const name = link.getAttribute("href").replace(/^\.\//, "");
    if (!name.endsWith(".css") || !Object.hasOwn(files, name)) continue;
    const style = doc.createElement("style");
    style.textContent = files[name];
    doc.head.append(style);
  }

  function copy(node) {
    if (node.nodeType === 3) return doc.createTextNode(node.textContent);
    if (!elements.has(node.localName)) return doc.createDocumentFragment();
    const clean = doc.createElement(node.localName);
    for (const attr of attributes) {
      if (node.hasAttribute(attr)) clean.setAttribute(attr, node.getAttribute(attr));
    }
    if (node.localName === "a" && node.hasAttribute("href")) {
      const href = node.getAttribute("href").replace(/^\.\//, "");
      const [name, fragment] = href.split("#");
      if (Object.hasOwn(files, name || page)) {
        clean.href = "#";
        clean.onclick = event => {
          event.preventDefault();
          openFile(name || page);
          if (fragment) doc.getElementById(fragment)?.scrollIntoView();
        };
      }
    }
    for (const child of node.childNodes) clean.append(copy(child));
    return clean;
  }
  doc.body.replaceChildren(...Array.from(source.childNodes, copy));
  doc.defaultView.scrollTo(0, 0);
}
