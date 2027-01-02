// Uppslag i läget Undertext: på en liggande iPad eller dator visas två sidor bredvid varandra, som i en uppslagen bok.
// Högersidan läses först. Nummer på sidor som inte finns, till exempel bredvid omslaget, sorteras bort av app.ts.
const wideScreen = matchMedia("(min-width:900px) and (min-height:600px) and (orientation:landscape)");
let isOn = false, readsRight = true;   // readsRight är sant när sidan man läser ligger till höger

export const isSpread = () => isOn;
export const watchScreen = (onChange: () => void) => wideScreen.addEventListener("change", onChange);
// Breda bilder, som en PDF där varje sida redan är ett uppslag, visas ensamma
export const fitsSpread = (canvas: HTMLCanvasElement) => wideScreen.matches && canvas.width <= canvas.height;

// Står omslaget ensamt ligger sida 2 till höger och sida 3 till vänster
export const isOnRight = (number: number, coverAlone: boolean) => number % 2 === (coverAlone ? 0 : 1);

// Storleken och platsen sköts av stil.css
export function layOut(canvas: HTMLCanvasElement, spread: boolean, onRight: boolean) {
  isOn = spread;
  readsRight = onRight;
  document.body.classList.toggle("spread", spread);
  document.body.classList.toggle("onright", onRight);
  document.body.style.setProperty("--shape", String(canvas.width / canvas.height));
}

// Hur många sidor bort den andra sidan i uppslaget ligger
export const stepToOther = () => readsRight ? 1 : -1;
// Hur många sidor bort nästa eller förra uppslag börjar
export const stepToSpread = (direction: 1 | -1) => direction === 1 ? (readsRight ? 2 : 1) : (readsRight ? -2 : -3);
// Sidorna att ha färdigritade, räknat från sidan man läser. Den andra sidan i uppslaget kommer först.
export const stepsAround = () => !isOn ? [1, -1] : readsRight ? [1, 2, 3, -1, -2] : [-1, 1, 2, -2, -3];

// Hur bilden ska glida när man byter sida. Inom uppslaget ligger den stilla.
export function movement(from: number, to: number, toRight: boolean, spread: boolean) {
  const forward = to > from ? 1 : -1;
  if (!isOn || !spread) return { steps: forward, slide: forward };
  const slide = to === from + stepToOther() && toRight !== readsRight ? 0 : 2 * forward;
  return { steps: slide + Number(readsRight) - Number(toRight), slide };
}
