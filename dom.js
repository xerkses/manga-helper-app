// Små hjälpare för att bygga sidan
export const $ = id => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
// En av ikonerna i index.html. Knappen måste ha ett eget namn om den inte har text.
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}
export const japanese = (text, props = {}) => el("span", { lang: "ja", textContent: text, ...props });
export const megabytes = bytes => Math.ceil(bytes / 1e6) + " MB";
