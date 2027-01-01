// Val av hur snabbt modellerna ska köras
import { $, el } from "../utils/dom.ts";
import { canUseCores, chooseSpeed, chosenSpeed, SPEEDS } from "../services/karnor.ts";

export function showSpeeds() {
  const current = chosenSpeed();
  $("speeds").append(...Object.entries(SPEEDS).map(([id, { name, cores }]) => {
    const choice = el("input", { type: "radio", name: "speed", value: id, checked: id === current });
    choice.onchange = () => chooseSpeed(id);
    return el("label", { className: "speed" }, choice, `${name}, ${cores === 1 ? "1 kärna" : cores + " kärnor"}`);
  }));
  $("restart").hidden = canUseCores;
}
