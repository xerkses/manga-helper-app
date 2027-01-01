// Startar och stoppar de tunga arbetarna. Telefonens minne räcker bara till en i taget.
import type { ReadBubble, TranslateJob, TranslateResult } from "../types/types.ts";
import { coreCount } from "./karnor.ts";
import { appUrl } from "../utils/adress.ts";

const workerUrl = (name: string) => appUrl(`workers/${name}.js`);

// Kastas när ett arbete avbryts med flit, till exempel för att sidan tas bort
export class Stopped extends Error {}

// Tar minnet slut stänger telefonen appen utan förvarning. Vi minns bara vilket steg som pågick, aldrig innehåll.
let running: string | null = null;
export function rememberStep(step: string | null) {
  running = step;
  // Stänger användaren appen hamnar den först i bakgrunden. Det är ingen krasch.
  const kept = document.hidden ? null : step;
  try { kept ? localStorage.setItem("steg", kept) : localStorage.removeItem("steg"); } catch {}
}
document.addEventListener("visibilitychange", () => rememberStep(running));
export function takeCrashedStep() {
  let step = null;
  try { step = localStorage.getItem("steg"); } catch {}
  rememberStep(null);
  return step;
}

// ---- Engångsarbeten: läsa sidan och slå upp ord ----
let job: { stop(): void } | null = null;
export const jobRunning = () => !!job;
export const stopJob = () => job?.stop();

interface JobOptions { step: string; onStep?: (text: string) => void; onBubble?: (bubble: ReadBubble) => void; transfer?: Transferable[] }

// Skickar message till arbetaren i workers/ och ger dess svar. Arbetaren avslutas efteråt, så att minnet blir fritt.
export function runJob<Result>(name: string, message: object, { step, onStep, onBubble, transfer = [] }: JobOptions): Promise<Result> {
  stopJob();
  const worker = new Worker(workerUrl(name), { type: "module" });
  rememberStep(step);
  return new Promise((done, fail) => {
    const end = () => { worker.terminate(); job = null; rememberStep(null); };
    job = { stop: () => { end(); fail(new Stopped()); } };
    worker.onerror = () => { end(); fail(new Error("Arbetaren kunde inte starta")); };
    worker.onmessage = ({ data }) => {
      if (data.step) return onStep?.(data.step);
      if (data.bubble) return onBubble?.(data.bubble);   // visas direkt, innan hela sidan är läst
      end();
      data.error ? fail(new Error(data.error)) : done(data);
    };
    worker.postMessage(message, transfer);
  });
}

// ---- Översättaren: tar tid att starta, så den får leva kvar mellan replikerna ----
interface Request { done(english: string): void; fail(reason: Error): void; onPartial(text: string): void }
interface Translator {
  worker: Worker;
  ready: Promise<void>;
  onFail(reason: Error): void;
  isReady: boolean;
  requests: Map<number, Request>;   // replikerna som väntar på svar
}
let translator: Translator | null = null;
let lastId = 0;
export const translatorReady = () => !!translator?.isReady;

// Ger ett löfte som blir klart när översättaren har startat
export function startTranslator() {
  if (translator) return translator.ready;
  const worker = new Worker(workerUrl("oversatt"), { type: "module" }), requests = new Map<number, Request>();
  let onStart = () => {}, onFail = (_reason: Error) => {};
  const ready = new Promise<void>((done, fail) => { onStart = done; onFail = fail; });
  const mine: Translator = translator = { worker, requests, ready, onFail, isReady: false };
  rememberStep("ladda översättaren");
  ready.catch(() => {});   // felet visas vid den replik som väntar
  worker.onerror = () => endTranslator(new Error("Översättaren kunde inte starta"));
  worker.onmessage = ({ data }: MessageEvent<TranslateResult>) => {
    if (data.error) return endTranslator(new Error(data.error));
    if (data.loaded) {
      mine.isReady = true;
      onStart();
    } else if (data.partial !== undefined) return requests.get(data.id)?.onPartial(data.partial);
    else {
      requests.get(data.id)?.done(data.english ?? "");
      requests.delete(data.id);
    }
    rememberStep(requests.size ? "översätta" : null);
  };
  worker.postMessage({ cores: coreCount() } satisfies TranslateJob);
  return ready;
}
export async function translateText(text: string, onPartial: (text: string) => void) {
  await startTranslator();
  if (!translator) throw new Stopped();
  const { worker, requests } = translator, id = ++lastId;
  rememberStep("översätta");
  return new Promise<string>((done, fail) => {
    requests.set(id, { done, fail, onPartial });
    worker.postMessage({ id, text });
  });
}
// Avbryter det som översätts nu, men låter översättaren leva kvar
export function interruptTranslation() {
  if (!translator?.requests.size) return;
  const { worker, requests } = translator;
  worker.postMessage({ interrupt: true } satisfies TranslateJob);
  for (const request of requests.values()) request.fail(new Stopped());
  requests.clear();
}
export const stopTranslator = () => endTranslator(new Stopped());
function endTranslator(reason: Error) {
  if (!translator) return;
  const { worker, requests, onFail } = translator;
  translator = null;
  worker.terminate();
  rememberStep(null);
  onFail(reason);   // gör ingenting om den redan har startat
  for (const request of requests.values()) request.fail(reason);
}
