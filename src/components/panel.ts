// Panelen med repliken. Låg visar den repliken och översättningen, hög visar också orden.
import { $, el, icon } from "../utils/dom.ts";
import { subtitlesOn } from "./undertext.ts";

const sheet = $("sheet");
const DRAG = 30;   // så många bildpunkter upp eller ned räcker för att ändra höjden
let tall = false;
try { tall = localStorage.getItem("panel") === "hög"; } catch {}   // går inte att läsa i privat surfning

// Raden överst, med handtaget i mitten och krysset till höger
export function grip(onClose: () => void) {
  sheet.classList.toggle("tall", tall);
  return el("div", { className: "grip" },
    el("button", { id: "grip", ariaExpanded: String(tall), onclick: () => setTall(!tall) }, el("span", { textContent: label() })),
    el("button", { id: "shut", className: "plain", ariaLabel: "Stäng", onclick: onClose }, icon("close")));
}
const label = () => tall ? "Dölj orden" : "Visa orden";

function setTall(value: boolean) {
  const before = sheet.offsetHeight;
  tall = value;
  try { localStorage.setItem("panel", tall ? "hög" : "låg"); } catch {}
  sheet.classList.toggle("tall", tall);
  sheet.scrollTop = 0;
  $("grip").ariaExpanded = String(tall);
  $("grip").querySelector("span")!.textContent = label();
  const grown = sheet.offsetHeight - before;
  if (grown > 0 && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
    sheet.animate([{ translate: `0 ${grown}px` }, { translate: "0 0" }], { duration: 200, easing: "ease-out" });
  }
}

// Dra upp för orden. Dra ned för att dölja dem, och en gång till för att stänga.
export function watchPanelDrag(onClose: () => void) {
  let startY: number | null = null;
  sheet.addEventListener("touchstart", e => {
    if (subtitlesOn()) return;   // där finns inget att dra upp eller stänga
    const onGrip = (e.target as Element).closest(".grip"), fits = sheet.scrollHeight <= sheet.clientHeight;
    const writing = (e.target as Element).closest("textarea");
    startY = e.touches.length === 1 && !writing && (onGrip || (!tall && fits)) ? e.touches[0].clientY : null;   // annars rullar man texten
  }, { passive: true });
  sheet.addEventListener("touchmove", e => {
    if (startY === null) return;
    if (e.cancelable) e.preventDefault();   // annars rullar sidan bakom
    const up = startY - e.touches[0].clientY;
    if (Math.abs(up) < DRAG) return;
    startY = null;   // bara en ändring per drag
    if (up > 0) { if (!tall) setTall(true); } else if (tall) setTall(false); else onClose();
  }, { passive: false });
}
