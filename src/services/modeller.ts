// Vilka modellfiler appen behöver, och hur de hämtas och sparas på enheten.
import { appUrl } from "../utils/adress.ts";

// Adresserna pekar på fasta versioner, så att filerna aldrig byts ut under fötterna på appen.
const HF = "https://huggingface.co/onnx-community/";
const OCR = HF + "manga-ocr-base-ONNX/resolve/f9023406bb2f6b17df67bc4a327c56ecd20611f0/";
const CACHE = "mangahjalpen-modeller-1";

type ModelFile = [url: string, size: number];
export const OCR_FILES: ModelFile[] = [
  [OCR + "onnx/encoder_model_quantized.onnx", 86967767],
  [OCR + "onnx/decoder_model_quantized.onnx", 29627936],
];

// Översättaren ligger i appens egen mapp: en krympt version, se README. Vikterna är delade i flera filer.
const local = (name: string) => appUrl("models/oversattare/" + name);
const SMALL_SIZES: [name: string, size: number][] = [
  ["config.json", 1566],
  ["generation_config.json", 137],
  ["tokenizer_config.json", 92935],
  ["tokenizer.json", 3296918],
  ["chat_template.jinja", 1296],
  ["model_q4.onnx", 177621],
];
const SMALL = SMALL_SIZES.map(([name, size]): ModelFile => [local(name), size]);
const WEIGHTS = Array.from({ length: 8 }, (_, i): ModelFile => [local("vikter-" + i), i < 7 ? 30000000 : 12818304]);
export const ALL_FILES = [...OCR_FILES, ...SMALL, ...WEIGHTS];

// Transformers.js frågar efter filerna med sina egna namn
export function translatorFile(url: string) {
  const name = url.split("?")[0].split("/").pop();
  if (name === "model_q4.onnx_data") return stored(WEIGHTS);
  const file = SMALL.find(f => f[0].endsWith("/" + name));
  return file ? stored([file]) : undefined;
}

// Stora filer sparas i bitar. En enda lagring på flera hundra MB kan hänga sig på mobilen.
const PART = 32e6;
const partKey = (url: string, i: number) => `${url}?del=${i}`;
const partCount = (size: number) => Math.ceil(size / PART);

export async function missingFiles() {
  const cache = await caches.open(CACHE), out: ModelFile[] = [];
  // Bitarna sparas i ordning, så finns den sista finns alla. Äldre versioner sparade filen hel.
  for (const file of ALL_FILES)
    if (!await cache.match(file[0]) && !await cache.match(partKey(file[0], partCount(file[1]) - 1))) out.push(file);
  return out;
}

export async function download(files: ModelFile[], onBytes: (bytes: number) => void, signal: AbortSignal) {
  const cache = await caches.open(CACHE);
  for (const [url, size] of files) {
    const res = await fetch(url, { signal, cache: "no-store" });
    if (!res.ok || !res.body) throw new Error("Servern svarade " + res.status);
    const reader = res.body.getReader(), last = partCount(size) - 1;
    let part = 0, chunks: Uint8Array<ArrayBuffer>[] = [], held = 0, got = 0;
    const save = async () => {
      await cache.put(partKey(url, part++), new Response(new Blob(chunks), { headers: { "x-storlek": String(size) } }));
      chunks = []; held = 0;
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.byteLength;
      if (got > size) throw new Error("Filen har fel storlek");
      let rest = value;
      while (part < last && held + rest.byteLength >= PART) {
        const cut = PART - held;
        chunks.push(rest.slice(0, cut)); rest = rest.subarray(cut);
        await save();
      }
      if (rest.byteLength) { chunks.push(rest.slice()); held += rest.byteLength; }
      onBytes(value.byteLength);
    }
    if (got !== size) throw new Error("Filen blev inte hel");
    await save();
  }
}

// Ger filerna ihopsatta till ett enda svar, med bitarna lästa en i taget.
export async function stored(files: ModelFile[]) {
  const cache = await caches.open(CACHE), keys: string[] = [];
  for (const [url, size] of files) {
    if (await cache.match(url)) keys.push(url);
    else for (let i = 0; i < partCount(size); i++) keys.push(partKey(url, i));
  }
  const body = new ReadableStream({
    async pull(c) {
      const part = await cache.match(keys.shift()!);
      if (!part) return c.error(new Error("En del av modellen saknas"));
      c.enqueue(new Uint8Array(await part.arrayBuffer()));
      if (!keys.length) c.close();
    },
  }, { highWaterMark: 0 });
  return new Response(body, { headers: { "content-length": String(files.reduce((n, f) => n + f[1], 0)) } });
}

// Tar bort filer från äldre versioner, så att de inte ligger kvar och tar plats
export async function removeOld() {
  const cache = await caches.open(CACHE), wanted = new Set(ALL_FILES.map(f => f[0]));
  for (const r of await cache.keys()) if (!wanted.has(r.url.split("?")[0])) await cache.delete(r);
}
export const removeModels = () => caches.delete(CACHE);
