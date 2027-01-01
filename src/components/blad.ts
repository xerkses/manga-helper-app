// Visar sidan, med sidorna bredvid utanför kanten: nästa till vänster och förra till höger, som i en japansk bok
import { $ } from "../utils/dom.ts";

const strip = $("page"), frame = $("frame");
let offset = 0;   // hur långt fingret har dragit sidan, i bildpunkter

export function showCanvas(canvas: HTMLCanvasElement) {
  canvas.className = "";
  strip.replaceChildren(canvas);
  rest();
}
export type Side = "next" | "previous";
export function placeBeside(canvas: HTMLCanvasElement, side: Side) {
  strip.querySelector("." + side)?.remove();
  canvas.className = side;
  strip.append(canvas);
}
export const removeBeside = () => strip.querySelectorAll(".next, .previous").forEach(canvas => canvas.remove());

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
export async function slideTo(canvas: HTMLCanvasElement, side: Side) {
  placeBeside(canvas, side);
  await slide(side === "next" ? "100%" : "-100%");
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
