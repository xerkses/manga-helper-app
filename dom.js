// Små hjälpare för att bygga sidan
export const $ = id => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
export const japanese = (text, props = {}) => el("span", { lang: "ja", textContent: text, ...props });
export const megabytes = bytes => Math.ceil(bytes / 1e6) + " MB";
