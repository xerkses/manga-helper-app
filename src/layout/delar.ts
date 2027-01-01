// Delar lång text i mindre bitar. Läsmodellen krymper allt till en liten kvadrat,
// så med mycket text på en gång blir tecknen för små för att läsas.
import { runs } from "./spalter.ts";
import type { Box, GrayImage } from "../types/types.ts";

// Hur en text kan delas i sidled. from och to är vänster och höger kant på sträckan.
export interface Cuts {
  middleGap(from: number, to: number): number | undefined;   // tomrummet närmast mitten, undefined om sträckan är för kort för att delas
  isTooMuch(from: number, to: number): boolean;              // så mycket text att modellen kan hoppa över något
  rightFirst: boolean;                                       // läsordningen mellan delarna
}
export const isHorizontal = ({ w, h }: { w: number; h: number }) => w > h * 1.5;

// ---- Bubblor som sitter ihop ----
// De hittas ibland som en enda ruta. Mellan dem är tomrummet bredare än en spalt, och så brett är det aldrig inne i en bubbla.
export function touchingBubbles(image: GrayImage): { from: number; to: number }[] {
  const { w, h } = image, whole = [{ from: 0, to: w }], width = columnWidth(inkPerColumn(image), w, h);
  if (!width) return whole;
  const ink = darkerThanAround(image);
  const hasText = (x: number) => { let sum = 0; for (let y = 0; y < h; y++) if (ink[y * w + x]) sum++; return sum > h * .01; };
  const parts: { from: number; to: number }[] = [];
  for (const text of runs(w, hasText)) {
    const last = parts.at(-1);
    if (last && text.from - last.to <= width) last.to = text.to; else parts.push({ ...text });
  }
  const real = parts.filter(part => part.to - part.from > width * .4);   // smalare är en bit av bubblans kant
  return real.length > 1 ? real : whole;
}

// ---- Lodrät text: delas mellan två spalter ----
// Ger undefined om bubblan inte har jämna spalter
export function columnCuts(image: GrayImage): Cuts | undefined {
  const rawInk = inkPerColumn(image), width = columnWidth(rawInk, image.w, image.h);
  if (!width) return undefined;
  const ink = smooth(rawInk, image.w / 300), count = (from: number, to: number) => Math.round((to - from) / width);
  return {
    rightFirst: true,
    isTooMuch: (from, to) => count(from, to) > 4,
    middleGap(from, to) {
      const columns = count(from, to);
      if (columns < 2) return undefined;
      const middle = to - (to - from) * Math.ceil(columns / 2) / columns;   // udda antal: den extra spalten hamnar till höger
      return emptiest(ink, middle - width * .6, middle + width * .6);
    },
  };
}

// ---- Vågrät text: delas i rader, och en lång rad mellan två tecken ----
// Hur mycket raderna lutar: så många punkter nedåt för varje punkt åt höger. Raka rader ger de tydligaste topparna.
export function findTilt(image: GrayImage) {
  const { w, h } = image, ink = darkerThanAround(image);
  let best = 0, highest = 0;
  for (let tilt = -.1; tilt <= .1; tilt += .005) {
    const perRow = new Array<number>(h).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const row = Math.round(y - (x - w / 2) * tilt);
      if (ink[y * w + x] && row >= 0 && row < h) perRow[row]++;
    }
    const clarity = perRow.reduce((sum, count) => sum + count ** 2, 0);
    if (clarity > highest) { highest = clarity; best = tilt; }
  }
  return best;
}
export function findRows({ gray, w, h }: GrayImage): Box[] {
  const ink = darkerThanAround({ gray, w, h });
  const share = (n: number, isInk: (i: number) => boolean) => { let sum = 0; for (let i = 0; i < n; i++) if (isInk(i)) sum++; return sum / n; };
  const perRow = Array.from({ length: h }, (_, y) => share(w, x => ink[y * w + x])), least = Math.max(.01, .15 * Math.max(...perRow));
  const rows = runs(h, y => perRow[y] > least), tallest = Math.max(...rows.map(r => r.to - r.from));
  return rows.filter(r => r.to - r.from > tallest * .5).map(({ from, to }) => {   // lägre rader är furigana
    const air = (to - from) * .2;   // utan luft runt tecknen läses de lätt fel
    const y = Math.floor(Math.max(0, from - air)), height = Math.ceil(Math.min(h, to + air)) - y;
    const filled = runs(w, x => share(height, i => ink[(y + i) * w + x]) > .05);
    const x = Math.max(0, Math.floor((filled[0]?.from ?? 0) - air * 1.5));
    return { x, y, w: Math.min(w, Math.ceil((filled.at(-1)?.to ?? w) + air * 1.5)) - x, h: height };
  });
}
export function rowCuts(row: GrayImage): Cuts {
  const ink = darkerThanAround(row), { w, h } = row;
  const perColumn = Array.from({ length: w }, (_, x) => { let sum = 0; for (let y = 0; y < h; y++) if (ink[y * w + x]) sum++; return sum; });
  return {
    rightFirst: false,
    isTooMuch: () => false,
    middleGap: (from, to) => to - from < h * 5 ? undefined : emptiest(perColumn, (from + to) / 2 - h * .7, (from + to) / 2 + h * .7),
  };
}
// Jämför varje punkt med medelvärdet runt den, för på ett foto är pappret olika ljust på olika ställen
function darkerThanAround({ gray, w, h }: GrayImage) {
  const near = 20, sums = new Float64Array((w + 1) * (h + 1));   // sums[y, x] är summan av allt ovanför och till vänster
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y + 1) * (w + 1) + x + 1;
    sums[i] = gray[y * w + x] + sums[i - 1] + sums[i - w - 1] - sums[i - w - 2];
  }
  return Array.from(gray, (light, i) => {
    const x = i % w, y = Math.floor(i / w);
    const left = Math.max(0, x - near), right = Math.min(w, x + near), top = Math.max(0, y - near), bottom = Math.min(h, y + near);
    const at = (x: number, y: number) => sums[y * (w + 1) + x];
    const sum = at(right, bottom) - at(left, bottom) - at(right, top) + at(left, top);
    return light < .75 * sum / ((right - left) * (bottom - top));
  });
}

// Hur stor del av varje lodrät linje som är text. Text är mörka punkter tätt intill ljusa,
// för då räknas inte en mörk teckning bakom bokstäverna.
function inkPerColumn({ gray, w, h }: GrayImage) {
  const near = Math.max(3, Math.round(h / 120)), ink = new Array<number>(w).fill(0);
  const isLight = (x: number, y: number) => x >= 0 && x < w && gray[y * w + x] > 215;   // utanför bilden blir undefined, alltså falskt
  const hasLightNear = (x: number, y: number) => {
    for (let d = 1; d <= near; d++) if (isLight(x - d, y) || isLight(x + d, y) || isLight(x, y - d) || isLight(x, y + d)) return true;
    return false;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (gray[y * w + x] < 110 && hasLightNear(x, y)) ink[x] += 1 / h;
  return ink;
}

// Spalterna ligger med jämna mellanrum. Avståndet är den förskjutning där mönstret liknar sig självt mest. 0 om det inte syns.
function columnWidth(ink: number[], w: number, h: number) {
  const slow = smooth(ink, Math.max(6, Math.min(w, h) / 10)), waves = smooth(ink, w / 300).map((v, i) => v - slow[i]);
  const likeness = (shift: number) => {
    let sum = 0;
    for (let x = shift; x < w; x++) sum += waves[x] * waves[x - shift];
    return sum / (w - shift);
  };
  const itself = likeness(0), least = Math.max(8, Math.round(h / 25));   // smalare än så är furigana
  const most = Math.min(w / 2, h / 3);   // i en bred ruta liknar även större avstånd varandra
  const values = Array.from({ length: Math.floor(most) + 1 }, (_, shift) => likeness(shift) / itself);
  const isTop = (i: number) => values[i] > .12 && values[i] > values[i - 1] && values[i] >= (values[i + 1] ?? 1);
  const tops = [...values.keys()].filter(i => i >= least && isTop(i)), highest = Math.max(...tops.map(i => values[i]));
  return tops.find(i => values[i] > .6 * highest) ?? 0;   // den första, för dubbla avståndet liknar också
}

function emptiest(ink: number[], from: number, to: number) {
  let best = Math.max(0, Math.round(from));
  for (let x = best; x < Math.min(ink.length, to); x++) if (ink[x] < ink[best]) best = x;
  return best;
}
// Två varv med medelvärdet av grannarna ger en mjuk kurva
function smooth(values: number[], radius: number) {
  const r = Math.max(1, Math.round(radius));
  const average = (list: number[]) => list.map((_, i) => {
    const near = list.slice(Math.max(0, i - r), i + r + 1);
    return near.reduce((a, b) => a + b) / near.length;
  });
  return average(average(values));
}
