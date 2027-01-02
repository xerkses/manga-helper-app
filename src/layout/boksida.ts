// Hittar en boksida i kamerabilden och rätar upp den.
// Sidan är en ljus fyrkant mot en mörkare bakgrund, ofta sned eftersom kameran sällan hålls helt rakt.
import type { GrayImage } from "../types/types.ts";

export interface Point { x: number; y: number }
export type Corners = [topLeft: Point, topRight: Point, bottomRight: Point, bottomLeft: Point];

const SMALLEST = .12;   // en sida täcker minst så stor del av bilden
const SQUARE = .86;     // så stor del av fyrhörningen måste vara sida, annars är det något annat ljust
const THUMB = .045;     // halva bredden på en tumme som håller i boken, som andel av bilden
const EDGE = 14;        // så mycket ljusare än bakgrunden är sidan minst vid kanten, av 255
const OUTSIDE = 8;      // så långt utanför kanten jämförs, i bildpunkter. Böjda sidor har inte helt raka kanter.
const CLEAR = .6;       // så stor del av varje kant måste synas tydligt

// Ger hörnen som andelar av bilden, eller null om ingen sida syns
export function findPage(image: GrayImage): Corners | null {
  const { w, h } = image, gray = blur(image), limit = brightnessLimit(gray);
  const bright = Uint8Array.from(gray, value => value > limit ? 1 : 0);
  // Fyll mörka serierutor och mittvecket, och ta sedan bort smala delar som sticker ut, till exempel tummar
  const gap = Math.round(w * .025), thumb = Math.round(w * THUMB);
  const filled = shrink(fillHoles(grow({ gray: bright, w, h }, gap)), gap);
  const points = largestPart(grow(shrink(filled, thumb), thumb));
  const outline = hull(points), size = area(outline);
  if (size < w * h * SMALLEST) return null;
  const corners = fourCorners(outline);
  if (!corners || size < area(corners) * SQUARE || !hasClearEdges({ gray, w, h }, corners)) return null;
  const inside = (value: number, most: number) => Math.min(1, Math.max(0, value / (most - 1)));
  return fromTopLeft(corners.map(({ x, y }) => ({ x: inside(x, w), y: inside(y, h) })));
}

function blur({ gray, w, h }: GrayImage) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, count = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
      for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { sum += gray[v * w + u]; count++; }
    out[y * w + x] = sum / count;
  }
  return out;
}
// Gränsen som bäst skiljer ljust från mörkt i bilden (Otsus metod)
function brightnessLimit(gray: Uint8Array) {
  const counts = new Array<number>(256).fill(0);
  for (const value of gray) counts[value]++;
  const total = counts.reduce((sum, count, value) => sum + count * value, 0);
  let best = 0, limit = 128, dark = 0, darkSum = 0;
  counts.forEach((count, value) => {
    dark += count;
    darkSum += count * value;
    const light = gray.length - dark;
    if (!dark || !light) return;
    const between = dark * light * (darkSum / dark - (total - darkSum) / light) ** 2;
    if (between > best) { best = between; limit = value; }
  });
  return limit;
}

// Växer eller krymper de ljusa delarna med steps bildpunkter åt varje håll, först i sidled och sedan i höjdled
const grow = (image: GrayImage, steps: number) => spread(image, steps, 1);
const shrink = (image: GrayImage, steps: number) => spread(image, steps, 0);
function spread({ gray, w, h }: GrayImage, steps: number, wanted: number): GrayImage {
  const along = (from: Uint8Array, length: number, lines: number, step: number, lineStep: number) => {
    const out = from.slice();
    for (let line = 0; line < lines; line++) for (let i = 0; i < length; i++) {
      if (from[line * lineStep + i * step] !== wanted) continue;
      for (let j = Math.max(0, i - steps); j <= Math.min(length - 1, i + steps); j++) out[line * lineStep + j * step] = wanted;
    }
    return out;
  };
  return { gray: along(along(gray, w, h, 1, w), h, w, w, 1), w, h };
}
// Alla punkter som hänger ihop med start och har samma värde. De märks i seen.
function connected({ gray, w, h }: GrayImage, start: number, seen: Uint8Array) {
  const found = [start];
  seen[start] = 1;
  for (let i = 0; i < found.length; i++) {
    const at = found[i], x = at % w;
    for (const next of [x ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) {
      if (next < 0 || next >= w * h || seen[next] || gray[next] !== gray[start]) continue;
      seen[next] = 1;
      found.push(next);
    }
  }
  return found;
}
// Gör mörka delar som är helt omringade av ljust ljusa, för de är serierutor på sidan
function fillHoles(image: GrayImage): GrayImage {
  const { w, h } = image, background = new Uint8Array(w * h);
  for (let i = 0; i < background.length; i++) {
    const isBorder = i < w || i >= w * (h - 1) || i % w === 0 || i % w === w - 1;
    if (isBorder && !image.gray[i] && !background[i]) connected(image, i, background);
  }
  return { gray: background.map(value => value ? 0 : 1), w, h };
}
// Punkterna i den största ljusa delen
function largestPart(image: GrayImage): Point[] {
  const seen = new Uint8Array(image.gray.length);
  let best: number[] = [];
  for (let i = 0; i < seen.length; i++) {
    if (!image.gray[i] || seen[i]) continue;
    const part = connected(image, i, seen);
    if (part.length > best.length) best = part;
  }
  return best.map(i => ({ x: i % image.w, y: Math.floor(i / image.w) }));
}

// ---- Geometri ----
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export const area = (points: Point[]) => Math.abs(points.reduce((sum, a, i) => {
  const b = points[(i + 1) % points.length];
  return sum + a.x * b.y - b.x * a.y;
}, 0)) / 2;

// Ett gummiband runt punkterna
function hull(points: Point[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const point of list) {
      while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, point) <= 0) out.pop();
      out.push(point);
    }
    return out.slice(0, -1);
  };
  return sorted.length < 3 ? [] : [...half(sorted), ...half(sorted.reverse())];
}
// Tar bort en kant i taget, den som ändrar formen minst, tills fyra är kvar
function fourCorners(outline: Point[]) {
  let points = outline;
  while (points.length > 4) {
    let best: Point[] | null = null, least = Infinity;
    for (let i = 0; i < points.length; i++) {
      const at = (step: number) => points[(i + step + points.length) % points.length];
      const corner = meetingPoint(at(-1), at(0), at(1), at(2));   // kanten från 0 till 1 försvinner och grannarna förlängs
      if (!corner) continue;
      const added = area([at(0), corner, at(1)]);
      if (added >= least) continue;
      least = added;
      best = points.map((point, j) => j === i ? corner : point).filter((_, j) => j !== (i + 1) % points.length);
    }
    if (!best) return null;
    points = best;
  }
  return points.length === 4 ? points : null;
}
// Där linjen a–b fortsätter förbi b och möter linjen d–c förlängd förbi c
function meetingPoint(a: Point, b: Point, c: Point, d: Point): Point | null {
  const abX = b.x - a.x, abY = b.y - a.y, dcX = c.x - d.x, dcY = c.y - d.y, slope = abX * dcY - abY * dcX;
  if (Math.abs(slope) < 1e-9) return null;
  const t = ((d.x - a.x) * dcY - (d.y - a.y) * dcX) / slope, u = ((d.x - a.x) * abY - (d.y - a.y) * abX) / slope;
  return t >= 1 && u >= 1 ? { x: a.x + t * abX, y: a.y + t * abY } : null;
}
function fromTopLeft(points: Point[]): Corners {
  const middle = { x: points.reduce((sum, p) => sum + p.x, 0) / 4, y: points.reduce((sum, p) => sum + p.y, 0) / 4 };
  const around = [...points].sort((a, b) => Math.atan2(a.y - middle.y, a.x - middle.x) - Math.atan2(b.y - middle.y, b.x - middle.x));
  const first = around.reduce((best, p, i) => p.x + p.y < around[best].x + around[best].y ? i : best, 0);
  return [0, 1, 2, 3].map(i => around[(first + i) % 4]) as Corners;
}
// Är det mörkare strax utanför alla fyra kanterna? Annars är det bara ljuset som faller olika på ett ljust bord.
function hasClearEdges({ gray, w, h }: GrayImage, corners: Point[]) {
  const middle = { x: corners.reduce((sum, p) => sum + p.x, 0) / 4, y: corners.reduce((sum, p) => sum + p.y, 0) / 4 };
  const valueAt = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? null : gray[Math.floor(y) * w + Math.floor(x)];
  let visible = 0;   // antalet kanter som är inne i bilden
  const allClear = corners.every((a, i) => {
    const b = corners[(i + 1) % 4], length = Math.hypot(b.x - a.x, b.y - a.y);
    let outX = (b.y - a.y) / length, outY = (a.x - b.x) / length;   // vinkelrätt ut från sidan
    if (outX * (a.x - middle.x) + outY * (a.y - middle.y) < 0) { outX = -outX; outY = -outY; }
    let clear = 0, count = 0;
    for (let part = .05; part < 1; part += .05) {
      const x = a.x + (b.x - a.x) * part, y = a.y + (b.y - a.y) * part;
      const outside = valueAt(x + outX * OUTSIDE, y + outY * OUTSIDE);
      if (outside === null) continue;   // sidan fortsätter utanför bilden
      const inside = [0, 2, 4, 6, 8].map(step => valueAt(x - outX * step, y - outY * step) ?? 0);
      count++;
      if (Math.max(...inside) - outside > EDGE) clear++;
    }
    if (count) visible++;
    return clear >= count * CLEAR;
  });
  return allClear && visible >= 2;
}

// ---- Räta upp ----
// Hur stor den upprätade sidan blir, i bildpunkter. corners är bildpunkter här.
export function flatSize([a, b, c, d]: Corners, mostPixels: number) {
  const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const w = (length(a, b) + length(d, c)) / 2, h = (length(a, d) + length(b, c)) / 2, scale = Math.min(1, Math.sqrt(mostPixels / (w * h)));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}
// Flyttar varje bildpunkt så att hörnen hamnar i hörnen. from och to är färgpunkter (RGBA).
export function flatten(from: ImageData, corners: Corners, to: ImageData) {
  const [a, b, c, d] = corners, { width, data } = from;
  // Perspektivet: talen som för en punkt i den raka sidan till samma punkt i fotot
  const x1 = b.x - c.x, x2 = d.x - c.x, x3 = a.x - b.x + c.x - d.x, y1 = b.y - c.y, y2 = d.y - c.y, y3 = a.y - b.y + c.y - d.y;
  const size = x1 * y2 - x2 * y1, g = (x3 * y2 - x2 * y3) / size, k = (x1 * y3 - x3 * y1) / size;
  const xu = b.x - a.x + g * b.x, xv = d.x - a.x + k * d.x, yu = b.y - a.y + g * b.y, yv = d.y - a.y + k * d.y;
  for (let row = 0, at = 0; row < to.height; row++) for (let column = 0; column < to.width; column++, at += 4) {
    const u = (column + .5) / to.width, v = (row + .5) / to.height, depth = g * u + k * v + 1;
    const x = Math.min(from.width - 1.001, Math.max(0, (xu * u + xv * v + a.x) / depth - .5));
    const y = Math.min(from.height - 1.001, Math.max(0, (yu * u + yv * v + a.y) / depth - .5));
    const left = Math.floor(x), top = Math.floor(y), right = x - left, down = y - top, i = (top * width + left) * 4, below = i + width * 4;
    for (let color = 0; color < 3; color++) {   // blanda de fyra närmaste punkterna
      to.data[at + color] = (data[i + color] * (1 - right) + data[i + 4 + color] * right) * (1 - down)
        + (data[below + color] * (1 - right) + data[below + 4 + color] * right) * down;
    }
    to.data[at + 3] = 255;
  }
}
