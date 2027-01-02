// Visar sidan, med sidorna bredvid utanför kanten: nästa till vänster och förra till höger, som i en japansk bok
import { $ } from "../utils/dom.ts";

const strip = $("page"), frame = $("frame");
let offset = 0;   // hur långt fingret har dragit sidan, i bildpunkter

// En sida bredvid: steps är hur många sidor bort den ligger, räknat i läsriktningen
export interface Beside { canvas: HTMLCanvasElement; steps: number }

export function showCanvas(canvas: HTMLCanvasElement, other: Beside | null = null) {
  canvas.className = "";
  canvas.style.right = "";
  strip.replaceChildren(canvas);
  if (other) placeBeside(other);
  rest();
}
export function placeBeside({ canvas, steps }: Beside) {
  besides().find(old => old.dataset.steps === String(steps))?.remove();
  canvas.className = steps > 0 ? "next" : "previous";
  canvas.dataset.steps = String(steps);
  canvas.style.right = `${steps * 100}%`;
  strip.append(canvas);
}
export const removeBeside = (keepSteps = 0) => besides().forEach(canvas => { if (canvas.dataset.steps !== String(keepSteps)) canvas.remove(); });
const besides = () => [...strip.querySelectorAll<HTMLCanvasElement>(".next, .previous")];

export function drag(x: number) {
  const ready = strip.querySelector(x > 0 ? ".next" : ".previous");
  offset = ready ? x : x / 4;   // trögt när det inte finns någon sida att visa
  frame.classList.add("moving");
  strip.style.translate = offset + "px";
}
export async function slideBack() {
  await slide("0px");
  rest();
}
// distance är hur många sidor bilden ska glida, 0 om den nya sidan redan ligger rätt
export async function slideTo(pages: Beside[], distance: number) {
  if (!distance) return;
  pages.forEach(placeBeside);
  await slide(`${distance * 100}%`);
}

async function slide(end: string) {
  frame.classList.add("moving");
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  // fill håller kvar slutläget tills sidan är bytt, annars blinkar den gamla till
  await strip.animate([{ translate: offset + "px" }, { translate: end }], { duration: 220, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
}
function rest() {
  offset = 0;
  strip.getAnimations().forEach(animation => animation.cancel());
  strip.style.translate = "";
  frame.classList.remove("moving");
}
