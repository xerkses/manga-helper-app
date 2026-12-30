// Sparar själva appen på enheten så att den startar utan nät. Modellerna sparas för sig, i modeller.js.
const CACHE = "mangahjalpen-app-8";
const FILES = ["./", "index.html", "app.js", "modeller.js", "las.js", "ordning.js", "oversatt.js", "manifest.webmanifest", "ikon-180.png", "ikon-mork.png",
  "models/bubblor.onnx", "models/tecken.txt", "vendor/transformers.min.js", "vendor/ort.wasm.min.mjs",
  "vendor/ort-wasm-simd-threaded.mjs", "vendor/ort-wasm-simd-threaded.wasm",
  "ord.js", "kana.js", "ordanalys.js", "grammatik.js", "models/ordbok/ord.tsv.gz", "models/ordbok/kanji.tsv.gz", "vendor/kuromoji/kuromoji.js",
  ...["base", "cc", "check", "tid", "tid_map", "tid_pos", "unk", "unk_char", "unk_compat", "unk_invoke", "unk_map", "unk_pos"].map(n => `vendor/kuromoji/${n}.dat.gz`)];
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
