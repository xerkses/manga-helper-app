// En fråga med knappar. choices är { svar: knapptext }, där den första är den viktigaste.
// Ger det valda svaret, eller "" om frågan stängs utan val.
import { $, el } from "./dom.js";

export function ask(title, text, choices) {
  const dialog = $("ask");
  const buttons = Object.entries(choices).map(([answer, label], i) =>
    el("button", { textContent: label, className: i ? "" : "main", onclick: () => dialog.close(answer) }));
  dialog.replaceChildren(el("h2", { textContent: title }), el("p", { textContent: text }), ...buttons);
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise(done => { dialog.onclose = () => done(dialog.returnValue); });
}
