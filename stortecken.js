// Visar tecken stort på ett rutnät, så att det går att se hur de ritas. lines är texten under.
import { $, el } from "./dom.js";

export function showBig(text, lines) {
  const dialog = $("big"), close = () => dialog.close();
  const squares = [...text].map(c => el("span", {}, el("i", { textContent: c })));
  dialog.replaceChildren(
    el("div", { className: "squares", lang: "ja" }, ...squares),
    ...lines.filter(Boolean).map(line => el("p", { textContent: line })),
    el("button", { textContent: "Stäng", onclick: close }));
  dialog.onclick = event => { if (event.target === dialog) close(); };   // tryck utanför rutan
  dialog.showModal();
}
