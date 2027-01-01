// Delar en lång replik mellan två spalter. Läsmodellen krymper allt till en liten kvadrat,
// så med många spalter på en gång blir tecknen för små för att läsas.
import type { GrayImage } from "../types/types.ts";

export interface Columns { ink: number[]; width: number }   // hur mycket text det är på varje lodrät linje, och hur bred en spalt är

// Ger undefined om bubblan inte har jämna spalter
export function findColumns(image: GrayImage): Columns | undefined {
  if (image.w > image.h * 1.5) return undefined;   // vågrät text
  const ink = inkPerColumn(image), width = columnWidth(ink, image.w, image.h);
  return width ? { ink: smooth(ink, image.w / 300), width } : undefined;
}

export const countColumns = (columns: Columns, from: number, to: number) => Math.round((to - from) / columns.width);

// Ger var sträckan ska delas: i tomrummet närmast mitten. undefined om den bara är en spalt.
export function middleGap(columns: Columns, from: number, to: number): number | undefined {
  const { ink, width } = columns, count = countColumns(columns, from, to);
  if (count < 2) return undefined;
  const middle = to - (to - from) * Math.ceil(count / 2) / count;   // udda antal: den extra spalten hamnar till höger
  return emptiest(ink, middle - width * .6, middle + width * .6);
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
