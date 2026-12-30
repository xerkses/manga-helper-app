// Läsordning: dela sidan i vågräta band uppifrån och ned, och varje band i spalter från höger till vänster.
// Går det inte att dela (rutorna överlappar i båda led) läses de från höger till vänster.
export function readingOrder(boxes) {
  if (boxes.length < 2) return boxes;
  const rows = split(boxes, b => b.y, b => b.h);
  if (rows.length > 1) return rows.flatMap(readingOrder);
  const cols = split(boxes, b => b.x, b => b.w);
  if (cols.length > 1) return cols.reverse().flatMap(readingOrder);
  return [...boxes].sort((a, b) => (b.x + b.w) - (a.x + a.w) || a.y - b.y);
}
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
