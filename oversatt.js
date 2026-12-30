// Arbetare 2: översätter en replik i taget till engelska.
import { env, pipeline } from "./vendor/transformers.min.js";
import { LFM_ID, LFM_REV, stored } from "./modeller.js";
env.allowLocalModels = false;
env.useBrowserCache = false;
env.useCustomCache = true;
// Modellen läses bara från enhetens lagring, aldrig från nätet
env.customCache = { match: url => stored(String(url)), put: async () => {} };
env.fetch = async () => new Response(null, { status: 404 });
env.backends.onnx.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;

let ready;
onmessage = async ({ data }) => {
  try {
    ready ??= pipeline("text-generation", LFM_ID, { revision: LFM_REV, ...(data.engine === "gpu" ? { device: "webgpu", dtype: "q4f16" } : { device: "wasm", dtype: "q8", session_options: { enableCpuMemArena: false, enableMemPattern: false, extra: { session: { disable_prepacking: "1" } } } }) });
    const translate = await ready;
    if (!data.text) return postMessage({ loaded: true });
    const out = await translate([{ role: "system", content: "Translate to English." }, { role: "user", content: data.text }], { max_new_tokens: 120, do_sample: false });
    postMessage({ id: data.id, english: out[0].generated_text.at(-1).content.replace(/^\s*-\s*/, "").trim() });
  } catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
};
