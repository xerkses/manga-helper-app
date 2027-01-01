// Rutan med inställningarna, och valet av var den engelska översättningen visas
import { $ } from "../utils/dom.ts";

// Böcker och modeller går bara att ta bort från startsidan, för läsaren använder dem
export function openSettings(isReading: boolean) {
  $("storage").hidden = isReading;
  $("storagehint").hidden = !isReading;
  const dialog = $<HTMLDialogElement>("settings");
  dialog.showModal();
  dialog.scrollTop = 0;
}
export const closeSettings = () => $<HTMLDialogElement>("settings").close();
$("closesettings").onclick = closeSettings;

let isFirst = true;   // överst tills användaren väljer något annat
try { isFirst = localStorage.getItem("engelska") !== "under"; } catch {}   // går inte att läsa i privat surfning
export const englishFirst = () => isFirst;

export function showEnglishChoice(onChange: () => void) {
  const above = $<HTMLInputElement>("englishabove"), below = $<HTMLInputElement>("englishbelow");
  (isFirst ? above : below).checked = true;
  above.onchange = below.onchange = () => {
    isFirst = above.checked;
    try { localStorage.setItem("engelska", isFirst ? "överst" : "under"); } catch {}
    onChange();
  };
}
