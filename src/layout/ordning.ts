// Läsordning. Först letar vi efter mellanrummen mellan serierutorna och delar sidan längs dem:
// rader uppifrån och ned, och i varje rad rutor från höger till vänster. Mellanrummen får luta
// och bukta, eftersom sidan ofta är fotad snett. Sist ordnas bubblorna inne i varje ruta.
import type { Box, GrayImage } from "../types/types.ts";

// "along" går längs ett mellanrum och "across" tvärs över det, så samma kod duger för vågräta och lodräta
interface GutterMap { points: Float32Array; length: number; depth: number }
interface Gutters { horizontal: GutterMap; vertical: GutterMap }
// De mellanrum som redan är hittade runt om ett område
interface Area { top?: number; bottom?: number; left?: number; right?: number }
interface Cut<B> { score: number; parts: { boxes: B[]; area: Area }[] }
interface Item<B> { box: B; start: number; end: number; near: number; far: number }
interface Field { alongStart: number; acrossStart: number; length: number; depth: number }

const LINE = .86;     // så mycket mörkare än pappret ska en ramlinje vara
const ONE_LINE = .8;  // poäng när bara den ena ramlinjen syns
const WHITE = .4;     // poäng för vitt papper utan linjer
const BEND = .65;     // kostnad för varje steg i sidled
const TEXT = -50;     // ett mellanrum går aldrig genom text
const ENOUGH = .68;   // lägsta snittpoäng för ett mellanrum
const CLEAR = .85;    // från den här poängen är mellanrummet säkert
const BLACKER = .05;  // så mycket tydligare ska svarta mellanrum vara för att väljas framför vita

// image: { gray, w, h } med ljushet 0–255. Textrutorna i boxes har samma skala som bilden.
export function readingOrder<B extends Box>(boxes: B[], image: GrayImage): B[] {
  if (boxes.length < 2) return boxes;
  const gutters = clearestGutters(boxes, image);
  // I en liggande bild syns oftast ett helt uppslag. Då läses hela den högra sidan först.
  const spread = image.w > image.h * 1.1 ? cutColumns(boxes, gutters, {}) : null;
  const pages = spread ? spread.parts : [{ boxes, area: {} }];
  const panels = pages.flatMap(page => splitPanels(page.boxes, gutters, page.area));
  return panels.length > 1 ? panels.flatMap(orderInPanel) : orderWithoutPanels(boxes);
}

// Delar vid det tydligaste mellanrummet, om och om igen. Ett säkert vågrätt mellanrum går alltid
// först, så att rutor som står rakt under varandra läses rad för rad.
function splitPanels<B extends Box>(boxes: B[], gutters: Gutters, area: Area): B[][] {
  if (boxes.length < 2) return [boxes];
  const rows = cutRows(boxes, gutters, area), columns = cutColumns(boxes, gutters, area);
  const rowsFirst = rows && (!columns || rows.score >= Math.min(CLEAR, columns.score));
  const best = rowsFirst ? rows : columns;
  return best ? best.parts.flatMap(part => splitPanels(part.boxes, gutters, part.area)) : [boxes];
}

// ---- Hitta mellanrum ----
// Vissa sidor har svarta mellanrum. De hittas på samma sätt om bilden görs till ett negativ.
function clearestGutters(boxes: Box[], image: GrayImage) {
  const white = gutterMaps(image), black = gutterMaps({ ...image, gray: image.gray.map(light => 255 - light) });
  const clarity = (gutters: Gutters) => Math.max(cutRows(boxes, gutters, {})?.score ?? 0, cutColumns(boxes, gutters, {})?.score ?? 0);
  return clarity(black) > clarity(white) + BLACKER ? black : white;
}
// Ett mellanrum är papper med en mörkare ramlinje tätt intill på båda sidor. Linjen jämförs med
// pappret alldeles bredvid, så att tunna linjer syns även där fotot ligger i skugga.
// Bubblor ritas ofta ovanpå mellanrummen och döljer linjerna, så vitt med en eller ingen linje ger också poäng.
function gutterMaps({ gray, w, h }: GrayImage): Gutters {
  const brightness = paperBrightness(gray, w, h);
  const reach = Math.max(6, Math.round(Math.max(w, h) * .013));   // så långt bort får ramlinjen ligga

  // step är avståndet till nästa bildpunkt tvärs över mellanrummet: 1 i sidled, w i höjdled
  const points = (step: number) => {
    const out = new Float32Array(w * h);
    for (let i = reach * step; i < w * h - reach * step; i++) {
      if (brightness[i] <= .68) continue;
      const line = gray[i] * LINE;
      let before = false, after = false;
      for (let k = 1; k <= reach && !(before && after); k++) {
        before ||= gray[i - k * step] < line;
        after ||= gray[i + k * step] < line;
      }
      if (before && after) out[i] = 1;
      else if (brightness[i] > .85) out[i] = before || after ? ONE_LINE : WHITE;
    }
    return out;
  };
  // Båda kartorna läses längs mellanrummet, så den vågräta vänds
  return {
    horizontal: { points: turnMap(points(w), w, h), length: w, depth: h },
    vertical: { points: points(1), length: h, depth: w },
  };
}
function turnMap(map: Float32Array, w: number, h: number) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + y] = map[y * w + x];
  return out;
}

// Varje bildpunkts ljushet jämfört med pappret i närheten. Ett foto är olika ljust på olika ställen,
// så papprets ljushet mäts i ett grovt rutnät.
function paperBrightness(gray: Uint8Array, w: number, h: number) {
  const size = Math.max(16, Math.round(Math.max(w, h) / 24)), columns = Math.ceil(w / size), rows = Math.ceil(h / size);
  const cells = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const values: number[] = [];
    for (let y = row * size; y < Math.min(h, (row + 1) * size); y += 2)
      for (let x = column * size; x < Math.min(w, (column + 1) * size); x += 2) values.push(gray[y * w + x]);
    values.sort((a, b) => a - b);
    cells[row * columns + column] = values[Math.floor(values.length * .92)];
  }
  // Ljusaste grannrutan gäller, så att en mörk teckning inte räknas som papper
  const paper = cells.map((_, i) => {
    const column = i % columns, row = Math.floor(i / columns);
    let best = 40;
    for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++)
      for (let x = Math.max(0, column - 1); x <= Math.min(columns - 1, column + 1); x++) best = Math.max(best, cells[y * columns + x]);
    return best;
  });
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    out[y * w + x] = gray[y * w + x] / paper[Math.floor(y / size) * columns + Math.floor(x / size)];
  return out;
}

// ---- Dela längs ett mellanrum ----
function cutRows<B extends Box>(boxes: B[], gutters: Gutters, area: Area): Cut<B> | null {
  const found = findCut(boxes.map(b => ({ box: b, start: b.x, end: b.x + b.w, near: b.y, far: b.y + b.h })), gutters.horizontal, area.left, area.right);
  return found && { score: found.score, parts: [
    { boxes: found.before, area: { ...area, bottom: found.position } },
    { boxes: found.after, area: { ...area, top: found.position } },
  ] };
}
function cutColumns<B extends Box>(boxes: B[], gutters: Gutters, area: Area): Cut<B> | null {
  const found = findCut(boxes.map(b => ({ box: b, start: b.y, end: b.y + b.h, near: b.x, far: b.x + b.w })), gutters.vertical, area.top, area.bottom);
  return found && { score: found.score, parts: [   // höger före vänster
    { boxes: found.after, area: { ...area, left: found.position } },
    { boxes: found.before, area: { ...area, right: found.position } },
  ] };
}

const within = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value)));

// Hittar det tydligaste mellanrummet som skiljer textrutor åt
function findCut<B>(items: Item<B>[], map: GutterMap, from?: number, to?: number) {
  // Går till de mellanrum som redan är hittade, annars en bit utanför texten (längre ut ligger bordet och fingrarna)
  const margin = map.length * .04;
  const alongStart = within(from ?? Math.min(...items.map(t => t.start)) - margin, map.length - 1);
  const alongEnd = within(to ?? Math.max(...items.map(t => t.end)) + margin, map.length - 1);
  const acrossStart = within(Math.min(...items.map(t => t.near)), map.depth - 1);
  const acrossEnd = within(Math.max(...items.map(t => t.far)), map.depth - 1);
  const field = { alongStart, acrossStart, length: alongEnd - alongStart + 1, depth: acrossEnd - acrossStart + 1 };
  if (field.length < 8 || field.depth < 8) return null;

  const { totals, steps } = scorePaths(map, field, markText(items, field));
  // Flera mellanrum kan duga. Ta det bästa som faktiskt skiljer textrutor åt.
  const ends = [...totals.keys()].sort((a, b) => totals[b] - totals[a]);
  for (const end of ends) {
    const score = totals[end] / field.length;
    if (score < ENOUGH) return null;
    const path = followBack(end, steps, field), before: B[] = [], after: B[] = [];
    for (const t of items) {
      const along = within((t.start + t.end) / 2 - alongStart, field.length - 1);
      ((t.near + t.far) / 2 < path[along] ? before : after).push(t.box);
    }
    if (before.length && after.length) return { score, before, after, position: path.reduce((sum, v) => sum + v, 0) / path.length };
  }
  return null;
}

// Märker ut var det finns text. Kanten på textrutan räknas inte, för den är ofta lite för stor.
function markText(items: Item<unknown>[], { alongStart, acrossStart, length, depth }: Field) {
  const text = new Uint8Array(length * depth);
  for (const t of items) {
    const edge = (t.far - t.near) * .12;
    const near = within(t.near + edge - acrossStart, depth - 1), far = within(t.far - edge - acrossStart, depth - 1);
    for (let along = within(t.start - alongStart, length - 1); along <= within(t.end - alongStart, length - 1); along++)
      text.fill(1, along * depth + near, along * depth + far + 1);
  }
  return text;
}

// Går steg för steg längs området och minns den bästa vägen till varje punkt.
// totals är vägarnas poäng vid slutet, steps är hur man kom till varje punkt (-1, 0 eller 1 i sidled).
function scorePaths(map: GutterMap, { alongStart, acrossStart, length, depth }: Field, text: Uint8Array) {
  const steps = new Int8Array(length * depth);
  let totals = new Float32Array(depth), next = new Float32Array(depth);
  for (let along = 0; along < length; along++) {
    const row = (along + alongStart) * map.depth + acrossStart;
    for (let across = 0; across < depth; across++) {
      let best = totals[across], step = 0;
      if (along && across && totals[across - 1] - BEND > best) { best = totals[across - 1] - BEND; step = -1; }
      if (along && across < depth - 1 && totals[across + 1] - BEND > best) { best = totals[across + 1] - BEND; step = 1; }
      steps[along * depth + across] = step;
      next[across] = best + (text[along * depth + across] ? TEXT : map.points[row + across]);
    }
    [totals, next] = [next, totals];
  }
  return { totals, steps };
}
function followBack(end: number, steps: Int8Array, { acrossStart, length, depth }: Field) {
  const path = new Int32Array(length);
  for (let along = length - 1, across = end; along >= 0; along--) {
    path[along] = across + acrossStart;
    across += steps[along * depth + across];
  }
  return path;
}

// ---- Ordna textrutor efter läget ----
// Inne i en ruta: spalter från höger till vänster, och uppifrån och ned i varje spalt
function orderInPanel<B extends Box>(boxes: B[]): B[] {
  const columns = splitColumns(boxes);
  if (columns.length > 1) return columns.flatMap(orderInPanel);
  const rows = splitRows(boxes);
  return rows.length > 1 ? rows.flatMap(orderInPanel) : rightToLeft(boxes);
}
// Hittades inga rutor: rader först, sedan spalter
function orderWithoutPanels<B extends Box>(boxes: B[]): B[] {
  const rows = splitRows(boxes);
  if (rows.length > 1) return rows.flatMap(orderWithoutPanels);
  const columns = splitColumns(boxes);
  return columns.length > 1 ? columns.flatMap(orderWithoutPanels) : rightToLeft(boxes);
}
const rightToLeft = <B extends Box>(boxes: B[]) => [...boxes].sort((a, b) => (b.x + b.w) - (a.x + a.w) || a.y - b.y);
const splitRows = <B extends Box>(boxes: B[]) => splitApart(boxes, b => b.y, b => b.h);
const splitColumns = <B extends Box>(boxes: B[]) => splitApart(boxes, b => b.x, b => b.w).reverse();
function splitApart<B extends Box>(boxes: B[], start: (box: B) => number, size: (box: B) => number) {
  const groups: B[][] = [];
  let end = -Infinity;
  for (const b of [...boxes].sort((a, b) => start(a) - start(b))) {
    const slack = size(b) * .1;   // rutor som bara nuddar varandra räknas som skilda
    if (start(b) + slack >= end) groups.push([]);
    groups.at(-1)!.push(b);
    end = Math.max(end, start(b) + size(b) - slack);
  }
  return groups;
}

// Hur stor del av två rutor som är gemensam, 0 till 1
export function overlap(a: Box, b: Box) {
  const both = sharedArea(a, b);
  return both / (area(a) + area(b) - both);
}
const area = (b: Box) => b.w * b.h;
function sharedArea(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return Math.max(0, w) * Math.max(0, h);
}
// Ligger rutan runt minst två andra bubblor? Då är den en dubblett. Små rutor räknas inte, för de kan vara furigana.
export function surroundsOthers(box: Box, all: Box[]) {
  const inside = all.filter(b => b !== box && sharedArea(box, b) > .7 * area(b));
  return inside.length >= 2 && inside.reduce((sum, b) => sum + area(b), 0) > .3 * area(box);
}
