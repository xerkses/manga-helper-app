// Startar och stoppar de tunga arbetarna. Telefonens minne räcker bara till en i taget.

// Kastas när ett arbete avbryts med flit, till exempel för att sidan tas bort
export class Stopped extends Error {}

// Tar minnet slut stänger telefonen appen utan förvarning. Vi minns bara vilket steg som pågick, aldrig innehåll.
export function rememberStep(step) {
  try { step ? localStorage.setItem("steg", step) : localStorage.removeItem("steg"); } catch {}
}
export function takeCrashedStep() {
  let step = null;
  try { step = localStorage.getItem("steg"); } catch {}
  rememberStep(null);
  return step;
}

// ---- Engångsarbeten: läsa sidan och slå upp ord ----
let job = null;
export const jobRunning = () => !!job;
export const stopJob = () => job?.stop();

// Skickar message till arbetaren i file och ger dess svar. Arbetaren avslutas efteråt, så att minnet blir fritt.
export function runJob(file, message, { step, onStep, transfer = [] }) {
  stopJob();
  const worker = new Worker(file, { type: "module" });
  rememberStep(step);
  return new Promise((done, fail) => {
    const end = () => { worker.terminate(); job = null; rememberStep(null); };
    job = { stop: () => { end(); fail(new Stopped()); } };
    worker.onerror = () => { end(); fail(new Error("Arbetaren kunde inte starta")); };
    worker.onmessage = ({ data }) => {
      if (data.step) return onStep(data.step);
      end();
      data.error ? fail(new Error(data.error)) : done(data);
    };
    worker.postMessage(message, transfer);
  });
}

// ---- Översättaren: tar tid att starta, så den får leva kvar mellan replikerna ----
let translator = null;   // { worker, ready, isReady, requests }
let lastId = 0;
export const translatorReady = () => !!translator?.isReady;

// Ger ett löfte som blir klart när översättaren har startat
export function startTranslator() {
  if (translator) return translator.ready;
  const worker = new Worker("oversatt.js", { type: "module" }), requests = new Map();
  const mine = translator = { worker, requests, isReady: false };
  rememberStep("ladda översättaren");
  mine.ready = new Promise((done, fail) => requests.set("start", { done, fail }));
  mine.ready.catch(() => {});   // felet visas vid den replik som väntar
  worker.onerror = () => endTranslator(new Error("Översättaren kunde inte starta"));
  worker.onmessage = ({ data }) => {
    if (data.error) return endTranslator(new Error(data.error));
    if (data.loaded) {
      mine.isReady = true;
      requests.get("start").done();
      requests.delete("start");
    } else if (data.partial !== undefined) return requests.get(data.id).onPartial(data.partial);
    else {
      requests.get(data.id).done(data.english);
      requests.delete(data.id);
    }
    rememberStep(requests.size ? "översätta" : null);
  };
  worker.postMessage({});
  return mine.ready;
}
export async function translateText(text, onPartial) {
  await startTranslator();
  const { worker, requests } = translator, id = ++lastId;
  rememberStep("översätta");
  return new Promise((done, fail) => {
    requests.set(id, { done, fail, onPartial });
    worker.postMessage({ id, text });
  });
}
export const stopTranslator = () => endTranslator(new Stopped());
function endTranslator(reason) {
  if (!translator) return;
  const { worker, requests } = translator;
  translator = null;
  worker.terminate();
  rememberStep(null);
  for (const request of requests.values()) request.fail(reason);
}
