// Arbetare 2: översätter en replik i taget till engelska.
import { env, InterruptableStoppingCriteria, pipeline, TextStreamer, type TextGenerator } from "../vendor/transformers.min.js";
import { setCores } from "../services/karnor.ts";
import { translatorFile } from "../services/modeller.ts";
import type { TranslateJob } from "../types/types.ts";
import { appUrl } from "../utils/adress.ts";
import { errorText } from "../utils/fel.ts";

env.allowLocalModels = false;
env.useBrowserCache = false;
env.useCustomCache = true;
env.useWasmCache = false;   // motorn sparas av sw.ts
// Modellen läses bara från enhetens lagring, aldrig från nätet
env.customCache = { match: async (url: unknown) => translatorFile(String(url)), put: async () => {} };
env.fetch = async () => new Response(null, { status: 404 });
env.backends.onnx.wasm.wasmPaths = { mjs: appUrl("vendor/ort-wasm-simd-threaded.mjs"), wasm: appUrl("vendor/ort-wasm-simd-threaded.wasm") };

// Vanlig processor, inte grafik: det tar mindre minne, och det är minnet som tar slut på mobilen
const OPTIONS = {
  device: "wasm", dtype: "q4",
  // Långsammare men snålare: håll inte kvar arbetsminne och gör inga extra kopior av vikterna
  session_options: { enableCpuMemArena: false, enableMemPattern: false, extra: { session: { disable_prepacking: "1" } } },
};
// Korta repliker som ”ん?” kan få modellen att upprepa sig: ”Hmm? Hmm? Hmm? Hmm? …”. Fyra gånger i rad räknas som att den har fastnat.
const STUCK = /(\S.{2,}?)(?:\s*\1){3}.*$/s;
const tidy = (text: string) => text.replace(/^\s*-\s*/, "").replace(STUCK, "$1").trim();   // modellen inleder ibland med ett talstreck
let ready: Promise<TextGenerator> | undefined;
let stopper: InterruptableStoppingCriteria | undefined;   // avbryter den översättning som pågår

async function start() {
  const translator = await pipeline("text-generation", "oversattare", OPTIONS);
  // En liten paus före varje nytt ord, annars kan arbetaren inte ta emot ett meddelande om att avbryta
  const { model } = translator, forward = model.forward.bind(model);
  model.forward = async input => {
    await new Promise(done => setTimeout(done));
    return forward(input);
  };
  return translator;
}

onmessage = async ({ data: { id, text, cores, interrupt } }: MessageEvent<TranslateJob>) => {
  if (interrupt) return stopper?.interrupt();
  if (cores) setCores(env.backends.onnx.wasm, cores);
  try {
    const translator = await (ready ??= start());
    if (!text) return postMessage({ loaded: true });
    // Visa orden allt eftersom, för hela repliken kan ta flera sekunder
    let sofar = "";
    const streamer = new TextStreamer(translator.tokenizer, {
      skip_prompt: true, skip_special_tokens: true,
      callback_function: part => {
        sofar += part;
        postMessage({ id, partial: tidy(sofar) });
        if (STUCK.test(sofar)) stopping_criteria.interrupt();
      },
    });
    const stopping_criteria = stopper = new InterruptableStoppingCriteria();
    const chat = [{ role: "system", content: "Translate to English." }, { role: "user", content: text }];
    const [answer] = await translator(chat, { max_new_tokens: 120, do_sample: false, streamer, stopping_criteria });
    postMessage({ id, english: tidy(answer.generated_text.at(-1)!.content) });
  } catch (e) { postMessage({ id, error: errorText(e) }); }
};
