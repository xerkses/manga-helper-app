// Hittar en boksida i kamerabilden och rätar upp den.
// Sidan eller omslaget är en fyrkant som skiljer sig från underlaget, ofta sned eftersom kameran sällan hålls helt rakt.
import type { GrayImage } from "../types/types.ts";

export interface Point { x: number; y: number }
export type Corners = [topLeft: Point, topRight: Point, bottomRight: Point, bottomLeft: Point];

const SMALLEST = .08;   // en sida täcker minst så stor del av bilden
const SQUARE = .86;     // så stor del av fyrhörningen måste vara sida, annars är det något annat
const THUMB = .045;     // halva bredden på en tumme som håller i boken, som andel av bilden
const OTHERS = .05;      // så mycket annat får finnas utanför sidan, som andel av sidan
const EDGE = 14;        // så mycket skiljer sig sidan från underlaget minst vid kanten, av 255
const OUTSIDE = 8;      // så långt utanför kanten jämförs, i bildpunkter. Böjda sidor har inte helt raka kanter.
const CLEAR = .75;       // så stor del av varje kant måste synas tydligt

// En liten färgbild, med röd, grön, blå och genomskinlighet för varje punkt
export interface ColorImage { data: Uint8ClampedArray; width: number; height: number }

// Ger hörnen som andelar av bilden, eller null om ingen sida syns.
// Letar både efter det som är ljust och efter det som skiljer sig från underlaget, och tar det som syns tydligast.
export function findPage({ data, width: w, height: h }: ColorImage): Corners | null {
  const colors = [0, 1, 2].map(color => blur({ gray: Uint8Array.from({ length: w * h }, (_, i) => data[i * 4 + color]), w, h }));
  const brightness = Uint8Array.from({ length: w * h }, (_, i) => .299 * colors[0][i] + .587 * colors[1][i] + .114 * colors[2][i]);
  let best: Point[] | null = null, bestScore = 0;
  for (const values of [brightness, differenceFromBorder(colors, w, h)]) {
    const limit = bestLimit(values), isPage = Uint8Array.from(values, value => value > limit ? 1 : 0);
    const corners = findShape({ gray: isPage, w, h }), score = corners ? edgeClarity(colors, isPage, w, h, corners) : 0;
    if (score > bestScore) { best = corners; bestScore = score; }
  }
  const inside = (value: number, most: number) => Math.min(1, Math.max(0, value / (most - 1)));
  return best && fromTopLeft(best.map(({ x, y }) => ({ x: inside(x, w), y: inside(y, h) })));
}
// Hörnen på den största fyrhörningen av ettor
function findShape(image: GrayImage): Point[] | null {
  const { w, h } = image;
  // Fyll mörka serierutor och mittvecket, och ta sedan bort smala delar som sticker ut, till exempel tummar
  const gap = Math.round(w * .025), thumb = Math.round(w * THUMB);
  const filled = shrink(fillHoles(grow(image, gap)), gap);
  const shape = largestPart(grow(shrink(filled, thumb), thumb)), outline = hull(shape), size = area(outline);
  if (size < w * h * SMALLEST) return null;
  const corners = fourCorners(outline);
  if (!corners || size < area(corners) * SQUARE) return null;
  // Finns det mycket annat runtomkring är det troligen bara en serieruta som har hittats
  const others = filled.gray.reduce((sum, value) => sum + value, 0) - shape.length;
  return others > size * OTHERS ? null : withoutProtrusions(shape, corners, w, h);
}
// Hur mycket varje punkt skiljer sig från färgerna längs bildens kanter, där underlaget syns.
// Färger som varierar mycket i underlaget, som ljust och mörkt trä, räknas mindre (Mahalanobis avstånd).
function differenceFromBorder(colors: Uint8Array[], w: number, h: number) {
  const edge = Math.round(Math.min(w, h) * .04), border: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = Math.floor(i / w);
    if (x < edge || y < edge || x >= w - edge || y >= h - edge) border.push(i);
  }
  const mean = colors.map(color => border.reduce((sum, i) => sum + color[i], 0) / border.length);
  const spread = colors.map((a, j) => colors.map((b, k) =>
    border.reduce((sum, i) => sum + (a[i] - mean[j]) * (b[i] - mean[k]), 0) / border.length + (j === k ? 16 : 0)));
  const [[a, b, c], [, d, e], [, , f]] = spread;
  const size = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);
  const [aa, bb, cc, ab, ac, bc] = [d * f - e * e, a * f - c * c, a * d - b * b, c * e - b * f, b * e - c * d, b * c - a * e].map(value => value / size);
  return Uint8Array.from({ length: w * h }, (_, i) => {
    const r = colors[0][i] - mean[0], g = colors[1][i] - mean[1], u = colors[2][i] - mean[2];
    return Math.min(255, 16 * Math.sqrt(r * r * aa + g * g * bb + u * u * cc + 2 * (r * g * ab + r * u * ac + g * u * bc)));
  });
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
// Gränsen som bäst delar upp värdena i höga och låga (Otsus metod)
function bestLimit(gray: Uint8Array) {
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
// Ett bokmärke som sticker ut flyttar hela kanten. Därför dras varje kant om genom de punkter där flest ligger på rad.
function withoutProtrusions(shape: Point[], corners: Point[], w: number, h: number) {
  const mask = new Uint8Array(w * h);
  for (const { x, y } of shape) mask[y * w + x] = 1;
  const middle = { x: corners.reduce((sum, p) => sum + p.x, 0) / 4, y: corners.reduce((sum, p) => sum + p.y, 0) / 4 };
  const sides = corners.map((a, i) => {
    const b = corners[(i + 1) % 4], rim: Point[] = [];
    for (let part = .06; part < .95; part += .03) {
      // Gå från kanten mot mitten tills sidan börjar
      const start = { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
      const inX = middle.x - (a.x + b.x) / 2, inY = middle.y - (a.y + b.y) / 2, length = Math.hypot(inX, inY);
      for (let step = 0; step < length / 3; step++) {
        const x = start.x + inX / length * step, y = start.y + inY / length * step;
        if (mask[Math.round(y) * w + Math.round(x)]) { rim.push({ x, y }); break; }
      }
    }
    return bestLine(innerPart(rim, a, b, middle), middle) ?? [a, b];
  });
  const fixed = sides.map((side, i) => crossing(sides[(i + 3) % 4], side));
  return fixed.every(point => point) ? fixed as Point[] : corners;
}
// Där något sticker ut gör kanten ett hopp. Behåller de punkter som ligger längst in, om de är tillräckligt många.
function innerPart(rim: Point[], a: Point, b: Point, middle: Point) {
  const length = Math.hypot(b.x - a.x, b.y - a.y), inward = Math.sign(cross(a, b, middle)), JUMP = 2.5;
  const depths = rim.map(p => cross(a, b, p) / length * inward);
  let level = 0;   // summan av hoppen hittills
  const levels = depths.map((depth, i) => {
    const step = i ? depth - depths[i - 1] : 0;
    return level += Math.abs(step) > JUMP ? step : 0;
  });
  const near = (wanted: number) => rim.filter((_, i) => Math.abs(levels[i] - wanted) < JUMP);
  const innermost = [...new Set(levels)].sort((x, y) => y - x).find(wanted => near(wanted).length >= rim.length * .25);
  return innermost === undefined ? rim : near(innermost);
}
// Linjen som flest punkter ligger på, om nästan alla andra ligger utanför den. Det som sticker ut får alltså vara stort.
function bestLine(points: Point[], middle: Point): Point[] | null {
  let best: Point[] | null = null, most = points.length * .35;
  points.forEach((a, i) => points.slice(i + 5).forEach(b => {   // punkter nära varandra ger en osäker riktning
    const length = Math.hypot(b.x - a.x, b.y - a.y), inward = Math.sign(cross(a, b, middle));
    const depths = points.map(p => cross(a, b, p) / length * inward);   // över noll är innanför linjen
    const count = depths.filter(depth => Math.abs(depth) < 1).length, inside = depths.filter(depth => depth >= 1).length;
    if (count > most && inside <= points.length * .15) { best = [a, b]; most = count; }
  }));
  return best;
}
function crossing([a, b]: Point[], [c, d]: Point[]): Point | null {
  const abX = b.x - a.x, abY = b.y - a.y, cdX = d.x - c.x, cdY = d.y - c.y, slope = abX * cdY - abY * cdX;
  if (Math.abs(slope) < 1e-9) return null;
  const t = ((c.x - a.x) * cdY - (c.y - a.y) * cdX) / slope;
  return { x: a.x + t * abX, y: a.y + t * abY };
}
function fromTopLeft(points: Point[]): Corners {
  const middle = { x: points.reduce((sum, p) => sum + p.x, 0) / 4, y: points.reduce((sum, p) => sum + p.y, 0) / 4 };
  const around = [...points].sort((a, b) => Math.atan2(a.y - middle.y, a.x - middle.x) - Math.atan2(b.y - middle.y, b.x - middle.x));
  const first = around.reduce((best, p, i) => p.x + p.y < around[best].x + around[best].y ? i : best, 0);
  return [0, 1, 2, 3].map(i => around[(first + i) % 4]) as Corners;
}
// Hur stor del av kanterna som syns tydligt, från 0 till 1. Ger 0 om någon kant är otydlig,
// för då är det bara ljuset som faller olika på ett bord i samma färg som sidan.
function edgeClarity(colors: Uint8Array[], isPage: Uint8Array, w: number, h: number, corners: Point[]) {
  const middle = { x: corners.reduce((sum, p) => sum + p.x, 0) / 4, y: corners.reduce((sum, p) => sum + p.y, 0) / 4 };
  const indexAt = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? null : Math.floor(y) * w + Math.floor(x);
  const shares: number[] = [];   // för de kanter som är inne i bilden
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4], length = Math.hypot(b.x - a.x, b.y - a.y);
    let outX = (b.y - a.y) / length, outY = (a.x - b.x) / length;   // vinkelrätt ut från sidan
    if (outX * (a.x - middle.x) + outY * (a.y - middle.y) < 0) { outX = -outX; outY = -outY; }
    let clear = 0, count = 0;
    for (let part = .05; part < 1; part += .05) {
      const x = a.x + (b.x - a.x) * part, y = a.y + (b.y - a.y) * part;
      const outside = indexAt(x + outX * OUTSIDE, y + outY * OUTSIDE);
      if (outside === null) continue;   // sidan fortsätter utanför bilden
      const differences = [0, 2, 4, 6, 8].map(step => {
        const inside = indexAt(x - outX * step, y - outY * step);
        return inside === null ? 0 : Math.max(...colors.map(color => Math.abs(color[inside] - color[outside])));
      });
      count++;
      if (Math.max(...differences) > EDGE && !isPage[outside]) clear++;
    }
    if (count) shares.push(clear / count);
  });
  return shares.length >= 2 && Math.min(...shares) >= CLEAR ? shares.reduce((sum, share) => sum + share, 0) / shares.length : 0;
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
