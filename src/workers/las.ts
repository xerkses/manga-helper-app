// Arbetare 1: hittar bubblorna och läser texten. Avslutas efter varje sida så att minnet blir fritt.
import * as ort from "../vendor/ort.wasm.min.mjs";
import { setCores } from "../services/karnor.ts";
import { OCR_FILES, stored } from "../services/modeller.ts";
import { type Cuts, columnCuts, findRows, findTilt, isHorizontal, rowCuts, touchingBubbles } from "../layout/delar.ts";
import { isJapanese, isMostlyLatin } from "../language/kana.ts";
import { overlap, readingOrder, surroundsOthers } from "../layout/ordning.ts";
import type { Box, GrayImage, ReadBubble, ReadJob, ReadResult } from "../types/types.ts";
import { appUrl } from "../utils/adress.ts";
import { errorText } from "../utils/fel.ts";

ort.env.wasm.wasmPaths = appUrl("vendor/");

// Långsammare men snålare: håll inte kvar arbetsminne och gör inga extra kopior av vikterna
const OPTIONS = { executionProviders: ["wasm"], enableCpuMemArena: false, enableMemPattern: false, extra: { session: { disable_prepacking: "1" } } };

// Samma bild ger alltid samma svar, så ett nytt försök görs med andra inställningar.
// margin är luften runt texten och least hur säker en textruta måste vara.
const ATTEMPTS = [{ margin: .06, least: .4 }, { margin: .1, least: .25 }];

async function session(res: Response) {
  return ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), OPTIONS);
}
// ---- De två läsmodellerna ----
// Den snabba läser alla bubblor. Den noggranna är tio gånger så stor och läser bara om det som den snabba är osäker på.
interface Reader {
  encode: ort.InferenceSession;
  decode: ort.InferenceSession;
  imageInput: string;   // vad decode kallar bilden
  longest: number;      // så många tecken klarar modellen
  sure: number;         // från den här säkerheten är texten oftast rätt läst
}
const loadFast = async (): Promise<Reader> => ({
  encode: await session(await fetch(appUrl("models/snabblasare/bild.onnx"))),
  decode: await session(await fetch(appUrl("models/snabblasare/tecken.onnx"))),
  imageInput: "memory", longest: 62, sure: .87,
});
const loadCareful = async (): Promise<Reader> => ({
  encode: await session(await stored([OCR_FILES[0]])),
  decode: await session(await stored([OCR_FILES[1]])),
  imageInput: "encoder_hidden_states", longest: 120, sure: SURE,
});
let careful: Promise<Reader> | null = null;
const carefulReader = () => careful ??= loadCareful();   // laddas först när den behövs, för den tar mycket minne
let chars: string[] = [];   // tecknen som modellerna kan, samma lista för båda

// En del av bilden, omritad till w × h punkter
function pixels(
  bitmap: ImageBitmap, sx: number, sy: number, sw: number, sh: number, w: number, h: number, canvasW = w, canvasH = h,
) {
  const g = new OffscreenCanvas(canvasW, canvasH).getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(bitmap, sx, sy, sw, sh, 0, 0, w, h);
  return g.getImageData(0, 0, canvasW, canvasH).data;
}

const brightness = (px: Uint8ClampedArray, i: number) => .299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2];

async function findBoxes(bitmap: ImageBitmap, finder: ort.InferenceSession, least: number): Promise<Box[]> {
  const N = 1024, W = bitmap.width, H = bitmap.height, r = N / Math.max(W, H);
  const px = pixels(bitmap, 0, 0, W, H, Math.round(W * r), Math.round(H * r), N, N), x = new Float32Array(3 * N * N);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = px[i * 4 + c] / 255;
  const { data: d } = (await finder.run({ images: new ort.Tensor("float32", x, [1, 3, N, N]) })).blk;
  const found: (Box & { score: number })[] = [];
  for (let i = 0; i < d.length; i += 7) {
    const score = d[i + 4] * Math.max(d[i + 5], d[i + 6]);
    if (score <= least) continue;
    const [centerX, centerY, w, h] = d.subarray(i, i + 4);
    found.push({ score, x: (centerX - w / 2) / r, y: (centerY - h / 2) / r, w: w / r, h: h / r });
  }
  // Behåll den säkraste rutan när flera ligger på samma text
  const keep: Box[] = [];
  for (const b of found.sort((a, b) => b.score - a.score)) if (keep.every(k => overlap(k, b) < .35)) keep.push(b);
  return keep.filter(b => !surroundsOthers(b, keep)).flatMap(b => separate(bitmap, b));
}
function separate(bitmap: ImageBitmap, b: Box): Box[] {
  const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y));
  const box = { x, y, w: Math.min(bitmap.width - x, Math.ceil(b.w)), h: Math.min(bitmap.height - y, Math.ceil(b.h)) };
  if (isHorizontal(box)) return [b];
  const parts = touchingBubbles(grayPart(bitmap, box));
  return parts.length > 1 ? parts.map(({ from, to }) => ({ ...box, x: x + from, w: to - from })) : [b];
}

// Sidan i gråskala och lagom storlek, så att läsordningen kan utgå från serierutorna
function inOrder(bitmap: ImageBitmap, boxes: Box[]) {
  const r = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height)), w = Math.round(bitmap.width * r), h = Math.round(bitmap.height * r);
  const px = pixels(bitmap, 0, 0, bitmap.width, bitmap.height, w, h), gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = brightness(px, i);
  const small = boxes.map(b => ({ x: b.x * r, y: b.y * r, w: b.w * r, h: b.h * r, box: b }));
  return readingOrder(small, { gray, w, h }).map(b => b.box);
}

// Den snabba modellen försöker först. Är den säker på allt behövs inte den noggranna.
// Vågrät text, som skyltar och omslag, är den sällan säker på, så där skulle försöket bara ta tid.
async function readBubble(bitmap: ImageBitmap, b: Box, fast: Reader | null, margin: number) {
  const quick = fast && !isHorizontal(b) ? await readWith(fast, bitmap, b, margin) : [];
  const isSure = quick.length && quick.every(piece => piece.sureness > fast!.sure && !isMostlyLatin(piece.text));
  if (isSure) return quick.map(piece => ({ ...piece, sureness: 1 }));   // så att texten räknas som säker längre fram
  return readWith(await carefulReader(), bitmap, b, margin);
}
// Ger oftast en text. Vågrät text som måste delas i rader, som på omslag, ger en per rad.
async function readWith(m: Reader, bitmap: ImageBitmap, b: Box, margin: number): Promise<Piece[]> {
  const pad = Math.max(4, margin * Math.min(b.w, b.h));
  const x = Math.floor(Math.max(0, b.x - pad)), y = Math.floor(Math.max(0, b.y - pad));
  const w = Math.floor(Math.min(bitmap.width, b.x + b.w + pad) - x), h = Math.floor(Math.min(bitmap.height, b.y + b.h + pad) - y);
  const box = { x, y, w, h }, whole = await readText(bitmap, box, m);
  if (whole.sureness > m.sure || isMostlyLatin(whole.text)) return [{ ...whole, box: b }];

  const image = grayPart(bitmap, box);
  if (!isHorizontal(box)) return [{ ...await readHalves(bitmap, box, 0, w, columnCuts(image), whole, m), box: b }];
  const tilt = findTilt(image), straight = straighten(bitmap, box, tilt), rows: Piece[] = [];
  for (const row of findRows(grayPart(straight, { x: 0, y: 0, w, h }))) {
    const reading = await readHalves(straight, row, 0, row.w, rowCuts(grayPart(straight, row)), await readText(straight, row, m), m);
    const sunk = tilt * (row.x + row.w / 2 - w / 2);   // så långt flyttades raden när den rätades upp
    rows.push({ ...reading, box: { ...row, x: x + row.x, y: y + row.y + sunk } });
  }
  straight.close();
  return join(rows).sureness > whole.sureness ? rows : [{ ...whole, box: b }];
}
// Klipper ut rutan och skjuter den i höjdled, så att lutande rader blir raka
function straighten(bitmap: ImageBitmap, { x, y, w, h }: Box, tilt: number) {
  const canvas = new OffscreenCanvas(w, h), context = canvas.getContext("2d")!;
  context.setTransform(1, -tilt, 0, 1, 0, tilt * w / 2);
  context.drawImage(bitmap, -x, -y);
  return canvas.transferToImageBitmap();
}
function grayPart(bitmap: ImageBitmap, { x, y, w, h }: Box): GrayImage {
  const px = pixels(bitmap, x, y, w, h, w, h);
  return { gray: Uint8Array.from({ length: w * h }, (_, i) => brightness(px, i)), w, h };
}

// Är modellen osäker läses halvorna för sig, och de delas vidare på samma sätt. Det säkraste behålls.
async function readHalves(bitmap: ImageBitmap, box: Box, from: number, to: number, cuts: Cuts | undefined, whole: Reading, m: Reader): Promise<Reading> {
  const gap = cuts?.middleGap(from, to);
  if (!cuts || !gap || whole.sureness > m.sure && !cuts.isTooMuch(from, to)) return whole;
  const read = async (from: number, to: number) => {
    const left = Math.max(0, from - 2), right = Math.min(box.w, to + 2);
    return readHalves(bitmap, box, from, to, cuts, await readText(bitmap, { ...box, x: box.x + left, w: right - left }, m), m);
  };
  const left = await read(from, gap), right = await read(gap, to);
  return surest(whole, join(cuts.rightFirst ? [right, left] : [left, right]));
}
const surest = (a: Reading, b: Reading) => b.sureness > a.sureness ? b : a;
function join(parts: Reading[]): Reading {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const sureness = parts.reduce((sum, part) => sum + part.sureness * part.length, 0) / (length || 1);
  return { text: parts.map(part => part.text).join(""), sureness, length };
}

const LIKELY = .75;   // ur engelsk text har påhittad japanska legat under det
const GUESS = .5;   // under det har texten varit ren gissning
const SURE = .9;   // rätt lästa bubblor ligger oftast på .95 och uppåt
interface Reading { text: string; sureness: number; length: number; isEnglish?: boolean }   // sureness är medelvärdet för tecknen, 0 till 1
interface Piece extends Reading { box: Box }
async function readText(bitmap: ImageBitmap, { x, y, w, h }: Box, m: Reader): Promise<Reading> {
  const px = pixels(bitmap, x, y, w, h, 224, 224), S = 224 * 224, input = new Float32Array(3 * S);
  for (let i = 0; i < S; i++) input[i] = input[S + i] = input[2 * S + i] = brightness(px, i) / 127.5 - 1;
  const hidden = Object.values(await m.encode.run({ pixel_values: new ort.Tensor("float32", input, [1, 3, 224, 224]) }))[0];
  const START = 2, END = 3, ids = [START];
  let sureness = 0;
  while (ids.length < m.longest && !isStuck(ids)) {
    const input_ids = new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const { data, dims } = Object.values(await m.decode.run({ input_ids, [m.imageInput]: hidden }))[0];
    const n = dims[dims.length - 1], from = data.length - n;
    let best = 0;
    for (let i = 1; i < n; i++) if (data[from + i] > data[from + best]) best = i;
    if (best === END) break;
    ids.push(best);
    sureness += chance(data.subarray(from), best);
  }
  // De första tecknen i listan är styrtecken, till exempel [CLS]
  const text = ids.slice(1).map(i => chars[i] ?? "").filter(c => !/^\[.+\]$/.test(c)).join("").replace(/##/g, "").replace(/\.{4,}/g, "...");
  const length = Math.max(1, ids.length - 1);
  if (ids.length >= m.longest) sureness = 0;   // texten tog inte slut, så resten saknas
  // Upprepade bokstäver är ingen text, och bara punkter är osäkert: då kan modellen ha missat resten
  if (isStuck(ids) && isLetter(text.slice(-1))) return { text: "", sureness: 0, length };
  return isJapanese(text) ? { text, sureness: sureness / length, length } : { text, sureness: 0, length: 0, isEnglish: isMostlyLatin(text) && sureness / length > SURE };
}
// Samma tecken tio gånger i rad, oftast punkter. Modellen slutar inte själv.
const isLetter = (char: string) => isJapanese(char) && !/[ー・]/.test(char);
const isStuck = (ids: number[]) => ids.length > 10 && ids.slice(-10).every(id => id === ids.at(-1));
// Modellens poäng för ett tecken, omräknad till hur troligt det är (softmax)
function chance(scores: ArrayLike<number>, i: number) {
  let sum = 0;
  for (let k = 0; k < scores.length; k++) sum += Math.exp(scores[k] - scores[i]);
  return 1 / sum;
}

// Rutan som andelar av bilden
const share = ({ x, y, w, h }: Box, { width, height }: ImageBitmap): Box => ({ x: x / width, y: y / height, w: w / width, h: h / height });

onmessage = async ({ data: { bitmap, attempt, cores } }: MessageEvent<ReadJob>) => {
  const { margin, least } = ATTEMPTS[attempt % ATTEMPTS.length];
  setCores(ort.env.wasm, cores);
  try {
    postMessage({ step: "Förbereder läsningen" });
    const finder = await session(await fetch(appUrl("models/bubblor.onnx")));
    postMessage({ step: "Letar efter bubblor" });
    const boxes = inOrder(bitmap, await findBoxes(bitmap, finder, least));
    await finder.release();   // en modell åt gången i minnet
    if (!boxes.length) return postMessage({ done: true, notJapanese: false } satisfies ReadResult);
    chars = (await (await fetch(appUrl("models/tecken.txt"))).text()).split("\n");
    const fast = attempt ? null : await loadFast();   // Läs om sidan: läs allt noggrant
    // Ur engelsk text gissar modellen fram latinska bokstäver och ibland japanska ord, men den är osäker på dem.
    // Därför hålls bubblorna kvar här tills det är troligt att sidan är på japanska.
    let held: { bubble: ReadBubble; isSure: boolean }[] = [], sure = 0, latin = 0;   // hur många tecken av varje
    const send = () => { for (const { bubble } of held) postMessage({ bubble }); held = []; };
    for (const [i, b] of boxes.entries()) {
      postMessage({ step: `Laddar ${i + 1} av ${boxes.length} bubblor` });
      for (const { text: read, sureness, isEnglish, box } of await readBubble(bitmap, b, fast, margin)) {
        // Latinska bokstäver sist i en osäker läsning är skräp, som rlo av PLUS, och förstör översättningen
        const text = sureness < SURE && !isMostlyLatin(read) ? read.replace(/[a-z]{2,}[.!]*$/i, "") : read;
        const isSure = isJapanese(text) && !isMostlyLatin(text) && sureness > LIKELY;
        if (isSure) sure += text.length;
        if (isMostlyLatin(text)) latin += text.length;
        // Säkert läst engelska visas också, som DEATH NOTE på en japansk sida
        if (isEnglish) held.push({ bubble: { text, box: share(box, bitmap) }, isSure: false });
        if (!isMostlyLatin(text) && isJapanese(text) && sureness > GUESS) held.push({ bubble: { text, box: share(box, bitmap), guessed: sureness < SURE }, isSure });
      }
      if (sure > latin) send();
    }
    const notJapanese = latin > sure;
    if (notJapanese) held = held.filter(h => h.isSure);
    send();
    postMessage({ done: true, notJapanese } satisfies ReadResult);
  } catch (e) { postMessage({ error: errorText(e) }); }
};
