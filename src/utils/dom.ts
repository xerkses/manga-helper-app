// Små hjälpare för att bygga sidan

// Elementet med ett visst id i index.html. Ange vilken sort det är när det behövs: $<HTMLInputElement>("slider")
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function el<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag, props: Partial<HTMLElementTagNameMap[Tag]> = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[Tag] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
// En av ikonerna i index.html. Knappen måste ha ett eget namn om den inte har text.
export function icon(name: string) {
  const SVG = "http://www.w3.org/2000/svg", svg = document.createElementNS(SVG, "svg"), use = document.createElementNS(SVG, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}
export const japanese = (text: string) => el("span", { lang: "ja", textContent: text });
export const megabytes = (bytes: number) => Math.ceil(bytes / 1e6) + " MB";
