// Arbetare 1: hittar bubblorna och läser texten. Avslutas efter varje sida så att minnet blir fritt.
import * as ort from "../vendor/ort.wasm.min.mjs";
import { setCores } from "../services/karnor.ts";
import { OCR_FILES, stored } from "../services/modeller.ts";
import { overlap, readingOrder } from "../layout/ordning.ts";
import type { Box, ReadBubble, ReadJob, ReadResult } from "../types/types.ts";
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
async function loadReader() {
  return {
    encode: await session(await stored([OCR_FILES[0]])),
    decode: await session(await stored([OCR_FILES[1]])),
    chars: (await (await fetch(appUrl("models/tecken.txt"))).text()).split("\n"),
  };
}
type Reader = Awaited<ReturnType<typeof loadReader>>;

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
  return keep;
}

// Sidan i gråskala och lagom storlek, så att läsordningen kan utgå från serierutorna
function inOrder(bitmap: ImageBitmap, boxes: Box[]) {
  const r = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height)), w = Math.round(bitmap.width * r), h = Math.round(bitmap.height * r);
  const px = pixels(bitmap, 0, 0, bitmap.width, bitmap.height, w, h), gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = brightness(px, i);
  const small = boxes.map(b => ({ x: b.x * r, y: b.y * r, w: b.w * r, h: b.h * r, box: b }));
  return readingOrder(small, { gray, w, h }).map(b => b.box);
}

async function readText(bitmap: ImageBitmap, b: Box, m: Reader, margin: number) {
  const pad = Math.max(4, margin * Math.min(b.w, b.h));
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  const w = Math.min(bitmap.width, b.x + b.w + pad) - x, h = Math.min(bitmap.height, b.y + b.h + pad) - y;
  const px = pixels(bitmap, x, y, w, h, 224, 224), S = 224 * 224, input = new Float32Array(3 * S);
  for (let i = 0; i < S; i++) input[i] = input[S + i] = input[2 * S + i] = brightness(px, i) / 127.5 - 1;
  const hidden = Object.values(await m.encode.run({ pixel_values: new ort.Tensor("float32", input, [1, 3, 224, 224]) }))[0];
  const START = 2, END = 3, ids = [START];
  while (ids.length < 120) {
    const input_ids = new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const { data, dims } = Object.values(await m.decode.run({ input_ids, encoder_hidden_states: hidden }))[0];
    const n = dims[2], from = data.length - n;
    let best = 0;
    for (let i = 1; i < n; i++) if (data[from + i] > data[from + best]) best = i;
    if (best === END) break;
    ids.push(best);
  }
  // De första tecknen i listan är styrtecken, till exempel [CLS]
  return ids.slice(1).map(i => m.chars[i] ?? "").filter(c => !/^\[.+\]$/.test(c)).join("").replace(/##/g, "");
}

onmessage = async ({ data: { bitmap, attempt, cores } }: MessageEvent<ReadJob>) => {
  const { margin, least } = ATTEMPTS[attempt % ATTEMPTS.length];
  setCores(ort.env.wasm, cores);
  try {
    postMessage({ step: "Laddar modellerna …" });
    const finder = await session(await fetch(appUrl("models/bubblor.onnx")));
    postMessage({ step: "Letar efter bubblor …" });
    const boxes = inOrder(bitmap, await findBoxes(bitmap, finder, least)), out: ReadBubble[] = [];
    await finder.release();   // en modell åt gången i minnet
    if (!boxes.length) return postMessage({ bubbles: [] } satisfies ReadResult);
    const m = await loadReader();
    for (const [i, b] of boxes.entries()) {
      postMessage({ step: `Läser bubbla ${i + 1} av ${boxes.length} …` });
      const text = await readText(bitmap, b, m, margin);
      const box = { x: b.x / bitmap.width, y: b.y / bitmap.height, w: b.w / bitmap.width, h: b.h / bitmap.height };   // andelar av bilden
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) out.push({ text, box });
    }
    postMessage({ bubbles: out } satisfies ReadResult);
  } catch (e) { postMessage({ error: errorText(e) }); }
};
