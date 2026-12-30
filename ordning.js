// Läsordning. Först letar vi efter mellanrummen mellan serierutorna och delar sidan längs dem:
// rader uppifrån och ned, och i varje rad rutor från höger till vänster. Mellanrummen får luta
// och bukta, eftersom sidan ofta är fotad snett. Sist ordnas bubblorna inne i varje ruta.

// image: { gray, w, h } med ljushet 0–255. Rutorna i boxes har samma skala som bilden.
export function readingOrder(boxes, image) {
  if (boxes.length < 2) return boxes;
  if (!image) return byPosition(boxes);
  const maps = gutterMaps(image), { w, h } = image;
  // I en liggande bild syns oftast ett helt uppslag. Då läses hela den högra sidan först.
  const pages = w > h * 1.1 ? cut(boxes, maps, "v", {}) : null;
  const found = (pages ? pages.parts : [{ boxes, area: {} }]).flatMap(p => panels(p.boxes, maps, p.area));
  return found.length > 1 ? found.flatMap(columnsFirst) : byPosition(boxes);
}

// Delar vid det tydligaste mellanrummet, om och om igen. Ett säkert vågrätt mellanrum går alltid
// först, så att rutor som står rakt under varandra läses rad för rad.
function panels(boxes, maps, area) {
  if (boxes.length < 2) return [boxes];
  const rows = cut(boxes, maps, "h", area), cols = cut(boxes, maps, "v", area);
  const best = rows && (!cols || rows.score >= Math.min(CLEAR, cols.score)) ? rows : cols;
  return best ? best.parts.flatMap(p => panels(p.boxes, maps, p.area)) : [boxes];
}

// ---- Mellanrum ----
const LINE = .86;     // så mycket mörkare än pappret ska en ramlinje vara
const ONE_LINE = .8;  // poäng när bara den ena ramlinjen syns
const WHITE = .4;     // poäng för vitt papper utan linjer
const BEND = .65;     // kostnad för varje steg i sidled
const ENOUGH = .68;   // lägsta snittpoäng för ett mellanrum
const CLEAR = .85;    // från den här poängen är mellanrummet säkert
// Ett mellanrum är papper med en mörkare ramlinje tätt intill på båda sidor. Linjen jämförs med
// pappret alldeles bredvid, så att tunna linjer syns även där fotot ligger i skugga.
// Bubblor ritas ofta ovanpå mellanrummen och döljer linjerna, så vitt med en eller ingen linje ger också poäng.
function gutterMaps({ gray, w, h }) {
  const paper = paperLevel(gray, w, h), R = Math.max(6, Math.round(Math.max(w, h) * .013));
  const light = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = gray[y * w + x] / paper(x, y);
    light[y * w + x] = r > .85 ? 2 : r > .68 ? 1 : 0;
  }
  const lined = step => {
    const out = new Float32Array(w * h);
    for (let i = R * step; i < w * h - R * step; i++) {
      if (!light[i]) continue;
      const line = gray[i] * LINE;
      let before = false, after = false;
      for (let k = 1; k <= R && !(before && after); k++) { before ||= gray[i - k * step] < line; after ||= gray[i + k * step] < line; }
      out[i] = before && after ? 1 : light[i] < 2 ? 0 : before || after ? ONE_LINE : WHITE;
    }
    return out;
  };
  return { w, h, across: lined(w), down: lined(1) };
}
// Papperets ljushet varierar över ett foto, så den mäts i ett grovt rutnät
function paperLevel(gray, w, h) {
  const S = Math.max(16, Math.round(Math.max(w, h) / 24)), gw = Math.ceil(w / S), gh = Math.ceil(h / S), grid = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const v = [];
    for (let y = gy * S; y < Math.min(h, (gy + 1) * S); y += 2) for (let x = gx * S; x < Math.min(w, (gx + 1) * S); x += 2) v.push(gray[y * w + x]);
    v.sort((a, b) => a - b);
    grid[gy * gw + gx] = v[Math.floor(v.length * .92)];
  }
  const at = (x, y) => {   // ljusaste grannrutan, så att en mörk teckning inte räknas som papper
    let best = 40;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (x + i >= 0 && y + j >= 0 && x + i < gw && y + j < gh) best = Math.max(best, grid[(y + j) * gw + x + i]);
    return best;
  };
  const top = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) top[y * gw + x] = at(x, y);
  return (x, y) => top[Math.floor(y / S) * gw + Math.floor(x / S)];
}

// Delar bubblorna längs det tydligaste mellanrummet, som ska gå tvärs över hela området.
// "h" är vågrätt och ger [övre, undre], "v" är lodrätt och ger [högra, vänstra].
function cut(boxes, maps, way, area) {
  const { w, h } = maps, flat = way === "h", map = flat ? maps.across : maps.down;
  const at = flat ? (a, b) => b * w + a : (a, b) => a * w + b;          // a går längs mellanrummet, b tvärs över
  const A = flat ? b => [b.x, b.x + b.w] : b => [b.y, b.y + b.h], B = flat ? b => [b.y, b.y + b.h] : b => [b.x, b.x + b.w];
  const lenA = flat ? w : h, lenB = flat ? h : w, clamp = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  // Går till de mellanrum som redan är hittade, annars en bit utanför texten (längre ut ligger bordet och fingrarna)
  const pad = lenA * .04, full = area[flat ? "cutX" : "cutY"] || {};
  const a0 = clamp(full.from ?? Math.min(...boxes.map(b => A(b)[0])) - pad, lenA - 1), a1 = clamp(full.to ?? Math.max(...boxes.map(b => A(b)[1])) + pad, lenA - 1);
  const b0 = clamp(Math.min(...boxes.map(b => B(b)[0])), lenB - 1), b1 = clamp(Math.max(...boxes.map(b => B(b)[1])), lenB - 1);
  const n = a1 - a0 + 1, m = b1 - b0 + 1;
  if (n < 8 || m < 8) return null;

  // Mellanrummet får inte gå genom text
  const text = new Uint8Array(n * m);
  for (const b of boxes) {
    const [p0, p1] = A(b), [q0, q1] = B(b), inset = (q1 - q0) * .12;
    for (let a = clamp(p0 - a0, n - 1); a <= clamp(p1 - a0, n - 1); a++) for (let q = clamp(q0 + inset - b0, m - 1); q <= clamp(q1 - inset - b0, m - 1); q++) text[a * m + q] = 1;
  }
  // Bästa sammanhängande väg genom området
  const TEXT = -50, from = new Int8Array(n * m);
  let score = new Float32Array(m), next = new Float32Array(m);
  for (let a = 0; a < n; a++) {
    for (let q = 0; q < m; q++) {
      let best = score[q], d = 0;
      if (a && q && score[q - 1] - BEND > best) { best = score[q - 1] - BEND; d = -1; }
      if (a && q < m - 1 && score[q + 1] - BEND > best) { best = score[q + 1] - BEND; d = 1; }
      from[a * m + q] = d;
      next[q] = best + (text[a * m + q] ? TEXT : map[at(a + a0, q + b0)]);
    }
    [score, next] = [next, score];
  }
  // Flera mellanrum kan duga. Ta det bästa som faktiskt skiljer bubblor åt.
  const ends = [...score.keys()].sort((x, y) => score[y] - score[x]);
  for (const end of ends) {
    if (score[end] / n < ENOUGH) break;
    const path = new Int32Array(n);
    for (let a = n - 1, q = end; a >= 0; a--) { path[a] = q + b0; q += from[a * m + q]; }
    const first = [], second = [];
    for (const b of boxes) {
      const a = clamp((A(b)[0] + A(b)[1]) / 2 - a0, n - 1);
      ((B(b)[0] + B(b)[1]) / 2 < path[a] ? first : second).push(b);
    }
    if (!first.length || !second.length) continue;
    const middle = path.reduce((sum, v) => sum + v, 0) / n, key = flat ? "cutY" : "cutX";
    const before = { boxes: first, area: { ...area, [key]: { ...area[key], to: middle } } };
    const after = { boxes: second, area: { ...area, [key]: { ...area[key], from: middle } } };
    return { score: score[end] / n, parts: flat ? [before, after] : [after, before] };
  }
  return null;
}

// ---- Utan rutor ----
function byPosition(boxes) {
  if (boxes.length < 2) return boxes;
  const rows = split(boxes, b => b.y, b => b.h);
  if (rows.length > 1) return rows.flatMap(byPosition);
  const cols = split(boxes, b => b.x, b => b.w);
  if (cols.length > 1) return cols.reverse().flatMap(byPosition);
  return rightToLeft(boxes);
}
// Inne i en ruta: spalter från höger till vänster, och uppifrån och ned i varje spalt
function columnsFirst(boxes) {
  if (boxes.length < 2) return boxes;
  const cols = split(boxes, b => b.x, b => b.w);
  if (cols.length > 1) return cols.reverse().flatMap(columnsFirst);
  const rows = split(boxes, b => b.y, b => b.h);
  return rows.length > 1 ? rows.flatMap(columnsFirst) : rightToLeft(boxes);
}
const rightToLeft = boxes => [...boxes].sort((a, b) => (b.x + b.w) - (a.x + a.w) || a.y - b.y);
function split(boxes, start, size) {
  const groups = [];
  let end = -Infinity;
  for (const b of [...boxes].sort((a, b) => start(a) - start(b))) {
    const slack = size(b) * .1;   // rutor som bara nuddar varandra räknas som skilda
    if (start(b) + slack >= end) groups.push([]);
    groups.at(-1).push(b);
    end = Math.max(end, start(b) + size(b) - slack);
  }
  return groups;
}

export function overlap(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return w * h / (a.w * a.h + b.w * b.h - w * h);
}
