// Val av hur snabbt modellerna ska köras, och om nästa sida ska läsas i förväg
import { $, el } from "../utils/dom.ts";
import { readsAhead, setReadsAhead } from "../services/forvag.ts";
import { canUseCores, chooseSpeed, chosenSpeed, SPEEDS } from "../services/karnor.ts";

export function showAheadChoice(onChange: (on: boolean) => void) {
  const choice = $<HTMLInputElement>("ahead");
  choice.checked = readsAhead();
  choice.onchange = () => {
    setReadsAhead(choice.checked);
    onChange(choice.checked);
  };
}
export function showSpeeds() {
  const current = chosenSpeed();
  $("speeds").append(...Object.entries(SPEEDS).map(([id, { name, cores }]) => {
    const choice = el("input", { type: "radio", name: "speed", value: id, checked: id === current });
    choice.onchange = () => chooseSpeed(id);
    return el("label", { className: "option" }, choice, `${name}, ${cores === 1 ? "1 kärna" : cores + " kärnor"}`);
  }));
  $("restart").hidden = canUseCores;
}
