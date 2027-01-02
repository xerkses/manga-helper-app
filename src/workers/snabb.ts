// Arbetare 4: översätter alla repliker på en gång med den lilla snabba översättaren, samma som i Firefox.
// Den är stelare i språket än oversatt.ts, som förbättrar texten efteråt.
import createBergamot from "../vendor/bergamot/bergamot-translator-worker.js";
import type { QuickJob, QuickResult } from "../types/types.ts";
import { appUrl } from "../utils/adress.ts";
import { errorText } from "../utils/fel.ts";

// Inställningarna som modellen är gjord för
const CONFIG = `beam-size: 1
normalize: 1.0
word-penalty: 0
cpu-threads: 0
gemm-precision: int8shiftAlphaAll
skip-cost: true
alignment: soft
quiet: true
quiet-translation: true
max-length-break: 128
mini-batch-words: 1024
workspace: 128
max-length-factor: 2.0
`;

async function load(path: string) {
  const res = await fetch(appUrl(path));
  if (!res.ok || !res.body) throw new Error("Hittar inte " + path);
  const body = path.endsWith(".gz") ? res.body.pipeThrough(new DecompressionStream("gzip")) : res.body;
  return new Uint8Array(await new Response(body).arrayBuffer());
}

async function translateAll(texts: string[]) {
  const engine = await createBergamot({ wasmBinary: await load("vendor/bergamot/bergamot-translator-worker.wasm") });
  const loadModel = async (name: string, alignment: number) => {
    const bytes = await load(`models/snabboversattare/${name}.bin.gz`);
    const memory = new engine.AlignedMemory(bytes.length, alignment);
    memory.getByteArrayView().set(bytes);
    return memory;
  };
  const vocabularies = new engine.AlignedMemoryList();
  vocabularies.push_back(await loadModel("ordlista", 64));
  const model = new engine.TranslationModel(CONFIG, await loadModel("modell", 256), await loadModel("ordval", 64), vocabularies, null);

  const input = new engine.VectorString(), options = new engine.VectorResponseOptions();
  for (const text of texts) {
    input.push_back(text);
    options.push_back({ alignment: false, html: false, qualityScores: false });
  }
  const answers = new engine.BlockingService({ cacheSize: 0 }).translate(model, input, options);
  return texts.map((_, i) => answers.get(i).getTranslatedText().trim());
}

onmessage = async ({ data }: MessageEvent<QuickJob>) => {
  try { postMessage({ english: await translateAll(data.texts) } satisfies QuickResult); }
  catch (e) { postMessage({ error: errorText(e) }); }
};
