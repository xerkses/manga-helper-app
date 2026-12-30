// Sparar själva appen på enheten så att den startar utan nät. Modellerna sparas för sig, i modeller.js.
const CACHE = "mangahjalpen-app-2";
const FILES = ["./", "index.html", "app.js", "modeller.js", "las.js", "ordning.js", "oversatt.js", "manifest.webmanifest", "ikon.png",
  "models/bubblor.onnx", "models/tecken.txt", "vendor/transformers.min.js", "vendor/ort.wasm.min.mjs",
  "vendor/ort-wasm-simd-threaded.mjs", "vendor/ort-wasm-simd-threaded.wasm",
  "vendor/ort-wasm-simd-threaded.asyncify.mjs", "vendor/ort-wasm-simd-threaded.asyncify.wasm"];
addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("mangahjalpen-app-") && k !== CACHE) await caches.delete(k);
  await clients.claim();
})()));
addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => await c.match(e.request, { ignoreSearch: true }) ?? fetch(e.request)));
});
