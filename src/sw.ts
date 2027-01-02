// Sparar själva appen på enheten så att den startar utan nät. Modellerna sparas för sig, i modeller.ts.
const worker = self as unknown as ServiceWorkerGlobalScope;
const CACHE = "mangahjalpen-app-0.44.0";   // samma versionsnummer som längst ned i public/index.html
const FILES = [
  "./", "index.html", "stil.css", "skin-black.css", "skin-bokhylla.css", "skin-veckotidning.css",
  "manifest.webmanifest", "ikon-180.png", "ikon-mork.png",
  "app.js",
  ...["blad", "fart", "fraga", "hylla", "installningar", "kamera", "ordkort", "panel", "rost", "skin", "stortecken", "svep", "undertext", "uppslag"].map(name => `components/${name}.js`),
  ...["arbetare", "bocker", "databas", "forbered", "forvag", "fysiskbok", "karnor", "modeller", "oversattning", "sida"].map(name => `services/${name}.js`),
  ...["las", "ord", "oversatt", "snabb"].map(name => `workers/${name}.js`),
  ...["arord", "grammatik", "kana", "kanjilasning", "liknande", "ordanalys", "ordbok", "oversattkoll", "pauser"].map(name => `language/${name}.js`),
  ...["boksida", "delar", "ordning", "spalter"].map(name => `layout/${name}.js`),
  ...["adress", "dom", "fel", "rader"].map(name => `utils/${name}.js`),
  "typsnitt/dela.woff2", "typsnitt/reggae.woff2", "typsnitt/shippori.woff2", "typsnitt/zen-500.woff2", "typsnitt/zen-900.woff2",
  "models/bubblor.onnx", "models/snabblasare/bild.onnx", "models/snabblasare/tecken.onnx", "models/tecken.txt", "models/ordbok/ord.tsv.gz", "models/ordbok/kanji.tsv.gz", "models/streck.tsv.gz",
  "vendor/transformers.min.js", "vendor/ort.wasm.min.mjs", "vendor/ort-wasm-simd-threaded.mjs", "vendor/ort-wasm-simd-threaded.wasm",
  "vendor/kuromoji/kuromoji.js",
  ...["base", "cc", "check", "tid", "tid_map", "tid_pos", "unk", "unk_char", "unk_compat", "unk_invoke", "unk_map", "unk_pos"]
    .map(name => `vendor/kuromoji/${name}.dat.gz`),
  "vendor/bergamot/bergamot-translator-worker.js", "vendor/bergamot/bergamot-translator-worker.wasm",
  ...["modell", "ordlista", "ordval"].map(name => `models/snabboversattare/${name}.bin.gz`),
  "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
  ...["jbig2", "openjpeg", "qcms_bg"].map(name => `vendor/pdfjs/wasm/${name}.wasm`),
  ...["H", "V", "EUC-H", "EUC-V", "90ms-RKSJ-H", "90ms-RKSJ-V", "90msp-RKSJ-H", "90msp-RKSJ-V", "90pv-RKSJ-H", "90pv-RKSJ-V",
    "UniJIS-UCS2-H", "UniJIS-UCS2-V", "UniJIS-UCS2-HW-H", "UniJIS-UCS2-HW-V", "UniJIS-UTF16-H", "UniJIS-UTF16-V",
    "UniJIS2004-UTF16-H", "UniJIS2004-UTF16-V", "Adobe-Japan1-UCS2"].map(name => `vendor/pdfjs/cmaps/${name}.bcmap`),
];

worker.addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // En fil i taget, så att ett nytt försök fortsätter där det förra slutade
  for (const f of FILES) {
    if (await cache.match(f)) continue;
    // Stora filer tas från den förra versionen. Ändras en av dem måste den därför få ett nytt namn.
    const old = /^(models|vendor)\//.test(f) && await caches.match(f);
    if (old) await cache.put(f, old); else await cache.add(new Request(f, { cache: "no-cache" }));
  }
  await worker.skipWaiting();
})()));

worker.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("mangahjalpen-app-") && k !== CACHE) await caches.delete(k);
  await worker.clients.claim();
})()));

worker.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => isolated(await c.match(e.request, { ignoreSearch: true }) ?? await fetch(e.request))));
});
// Med de här svarshuvudena får modellerna använda flera kärnor, se services/karnor.ts. GitHub Pages kan inte skicka dem.
function isolated(res: Response) {
  if (!res.ok) return res;
  const headers = new Headers(res.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(res.body, { status: res.status, headers });
}
