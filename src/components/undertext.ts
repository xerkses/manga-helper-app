// Läget Undertext: bara sidan och den engelska texten, en replik i taget. Ett tryck ger nästa replik.
import { $, el } from "../utils/dom.ts";
import { isJapanese } from "../language/kana.ts";
import type { Bubble } from "../types/types.ts";

let isOn = false;
try { isOn = localStorage.getItem("läsläge") === "undertext"; } catch {}   // går inte att läsa i privat surfning
export const subtitlesOn = () => isOn;

export function showModeChoice(onChange: () => void) {
  const learn = $<HTMLInputElement>("modelearn"), subtitles = $<HTMLInputElement>("modesubtitles");
  (isOn ? subtitles : learn).checked = true;
  document.body.classList.toggle("subtitles", isOn);
  learn.onchange = subtitles.onchange = () => {
    isOn = subtitles.checked;
    try { localStorage.setItem("läsläge", isOn ? "undertext" : "lär mig"); } catch {}
    document.body.classList.toggle("subtitles", isOn);
    onChange();
  };
}

// Texten längst ned, och en rad med prickar som visar hur långt man har kommit
export function subtitle(b: Bubble, number: number, total: number, reading: boolean) {
  const text = !isJapanese(b.text) ? b.text   // redan på engelska
    : b.state === "done" && b.english || b.quick || b.english
    || (b.state === "error" ? "Översättningen misslyckades." : reading ? "Läser sidan …" : b.state === "done" ? "…" : "Översätter …");
  const dots = Array.from({ length: total }, (_, i) => el("i", { className: i === number ? "on" : "" }));
  return [el("p", { className: "en", lang: "en", textContent: text }), el("div", { className: "dots", ariaHidden: "true" }, ...dots)];
}

// Ett tryck var som helst utom på knappar och rutor
export function watchTaps(onTap: () => void) {
  document.addEventListener("click", e => {
    const isControl = (e.target as Element).closest("button, a, input, textarea, label, dialog, #bar, #tools");
    if (isOn && !isControl && !$("read").hidden) onTap();
  });
}
