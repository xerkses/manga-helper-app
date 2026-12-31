// Sparar själva appen på enheten så att den startar utan nät. Modellerna sparas för sig, i modeller.js.
const CACHE = "mangahjalpen-app-9";
const FILES = [
  "./", "index.html", "stil.css", "manifest.webmanifest", "ikon-180.png", "ikon-mork.png",
  "app.js", "arbetare.js", "dom.js", "modeller.js", "ordkort.js", "rost.js",
  "las.js", "ordning.js", "ord.js", "ordanalys.js", "ordbok.js", "grammatik.js", "kana.js", "oversatt.js",
  "models/bubblor.onnx", "models/tecken.txt", "models/ordbok/ord.tsv.gz", "models/ordbok/kanji.tsv.gz",
  "vendor/transformers.min.js", "vendor/ort.wasm.min.mjs", "vendor/ort-wasm-simd-threaded.mjs", "vendor/ort-wasm-simd-threaded.wasm",
  "vendor/kuromoji/kuromoji.js",
  ...["base", "cc", "check", "tid", "tid_map", "tid_pos", "unk", "unk_char", "unk_compat", "unk_invoke", "unk_map", "unk_pos"]
    .map(name => `vendor/kuromoji/${name}.dat.gz`),
];

addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // En fil i taget, så att ett nytt försök fortsätter där det förra slutade
  for (const f of FILES) {
    if (await cache.match(f)) continue;
    // Stora filer tas från den förra versionen. Ändras en av dem måste den därför få ett nytt namn.
    const old = /^(models|vendor)\//.test(f) && await caches.match(f);
    if (old) await cache.put(f, old); else await cache.add(new Request(f, { cache: "no-cache" }));
  }
  await skipWaiting();
})()));

addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("mangahjalpen-app-") && k !== CACHE) await caches.delete(k);
  await clients.claim();
})()));

addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => await c.match(e.request, { ignoreSearch: true }) ?? fetch(e.request)));
});
