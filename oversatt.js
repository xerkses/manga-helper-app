// Arbetare 2: översätter en replik i taget till engelska.
import { env, pipeline, TextStreamer } from "./vendor/transformers.min.js";
import { translatorFile } from "./modeller.js";
env.allowLocalModels = false;
env.useBrowserCache = false;
env.useCustomCache = true;
env.useWasmCache = false;   // motorn sparas av sw.js
// Modellen läses bara från enhetens lagring, aldrig från nätet
env.customCache = { match: async url => translatorFile(String(url)), put: async () => {} };
env.fetch = async () => new Response(null, { status: 404 });
const vendor = name => new URL("./vendor/" + name, import.meta.url).href;
env.backends.onnx.wasm.wasmPaths = { mjs: vendor("ort-wasm-simd-threaded.mjs"), wasm: vendor("ort-wasm-simd-threaded.wasm") };
env.backends.onnx.wasm.numThreads = 1;

// Vanlig processor, inte grafik: det tar mindre minne, och det är minnet som tar slut på mobilen
const OPTIONS = {
  device: "wasm", dtype: "q4",
  // Långsammare men snålare: håll inte kvar arbetsminne och gör inga extra kopior av vikterna
  session_options: { enableCpuMemArena: false, enableMemPattern: false, extra: { session: { disable_prepacking: "1" } } },
};
const tidy = text => text.replace(/^\s*-\s*/, "").trim();   // modellen inleder ibland med ett talstreck
let ready;

onmessage = async ({ data: { id, text } }) => {
  try {
    const translator = await (ready ??= pipeline("text-generation", "oversattare", OPTIONS));
    if (!text) return postMessage({ loaded: true });
    // Visa orden allt eftersom, för hela repliken kan ta flera sekunder
    let sofar = "";
    const streamer = new TextStreamer(translator.tokenizer, {
      skip_prompt: true, skip_special_tokens: true,
      callback_function: part => { sofar += part; postMessage({ id, partial: tidy(sofar) }); },
    });
    const chat = [{ role: "system", content: "Translate to English." }, { role: "user", content: text }];
    const [answer] = await translator(chat, { max_new_tokens: 120, do_sample: false, streamer });
    postMessage({ id, english: tidy(answer.generated_text.at(-1).content) });
  } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
};
