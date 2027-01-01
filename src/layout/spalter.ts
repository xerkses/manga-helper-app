// Hittar bubblans lodräta spalter i bilden, så att repliken kan visas med en rad per spalt
import { isWord } from "../language/arord.ts";
import type { GrayImage, Part } from "../types/types.ts";

interface Run { from: number; to: number }


// Ger hur lång varje spalt är, från höger till vänster, i förhållande till teckenbredden.
// gray är bubblan i gråskala, w × h punkter.
export function columnLengths({ gray, w, h }: GrayImage): number[] {
  if (w > h * 1.5) return [];   // vågrät text
  const sorted = Uint8Array.from(gray).sort(), at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))];
  const middle = (at(.02) + at(.98)) / 2, lightText = at(.5) < middle;
  const isInk = (x: number, y: number) => (gray[y * w + x] < middle) !== lightText;
  const count = (n: number, test: (i: number) => boolean) => { let sum = 0; for (let i = 0; i < n; i++) if (test(i)) sum++; return sum; };

  const strips = runs(w, x => count(h, y => isInk(x, y)) > h * .01);
  const widest = Math.max(...strips.map(size));
  const columns = strips.filter(s => size(s) > widest * .6);   // smalare remsor är furigana
  return columns.reverse().map(({ from, to }) => {
    const parts = runs(h, y => count(to - from, i => isInk(from + i, y)) > 0);
    // Ett stort tomrum i spalten är en paus och inga tecken
    const pauses = parts.slice(1).map((part, i) => part.from - parts[i].to).filter(gap => gap > widest * .7);
    return (parts.at(-1)!.to - parts[0].from - pauses.reduce((a, b) => a + b, 0)) / widest;
  });
}
const size = (run: Run) => run.to - run.from;

// Sammanhängande sträckor där testet stämmer
export function runs(n: number, test: (i: number) => boolean) {
  const out: Run[] = [];
  for (let i = 0; i < n; i++) {
    if (!test(i)) continue;
    const last = out.at(-1);
    if (last?.to === i) last.to++; else out.push({ from: i, to: i + 1 });
  }
  return out;
}

// "..." och ・・・ tar ett teckens plats i boken
const places = (word: Part) => word.ruby.map(([text]) => text).join("").replace(/[.・]{2,}/g, "…").length;

// Märker de ord som börjar en ny spalt. Ett ord delas aldrig. Stämmer längderna inte med texten lämnas orden orörda.
export function markLines(words: Part[], lengths: number[]) {
  if (lengths.length < 2) return;
  const starts = [0];   // hur många tecken som kommer före varje ord
  for (const word of words) starts.push(starts.at(-1)! + places(word));
  const scale = starts.at(-1)! / lengths.reduce((a, b) => a + b);
  if (scale < .7 || scale > 1.5) return;   // spalterna gick inte att skilja åt

  const first = new Set<number>();
  let wanted = 0;
  for (const length of lengths.slice(0, -1)) {
    wanted += length * scale;
    // En partikel hör till ordet före och börjar sällan en spalt
    const isParticle = (word: Part) => isWord(word) && word.kind === "partikel";
    const distance = (i: number) => Math.abs(starts[i] - wanted) + (isParticle(words[i]) ? 1 : 0);
    const possible = [...words.keys()].filter(i => i > 0 && !/^[、。！？!?]/.test(words[i].ruby[0][0]));
    const best = possible.reduce((a, b) => distance(b) < distance(a) ? b : a, possible[0]);
    if (!best || distance(best) > 1.7 || first.has(best)) return;
    first.add(best);
  }
  for (const i of first) words[i].newLine = true;
}
