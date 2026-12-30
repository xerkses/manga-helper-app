// Vilka modellfiler appen behöver, och hur de hämtas och sparas på enheten.
// Adresserna pekar på fasta versioner, så att filerna aldrig byts ut under fötterna på appen.
const HF = "https://huggingface.co/onnx-community/";
const OCR = HF + "manga-ocr-base-ONNX/resolve/f9023406bb2f6b17df67bc4a327c56ecd20611f0/";
export const LFM_ID = "onnx-community/LFM2-350M-ENJP-MT-ONNX";
export const LFM_REV = "29e6195eb1f63ddb3fa29c320edd4f4b25fa4ae7";
const LFM = `https://huggingface.co/${LFM_ID}/resolve/${LFM_REV}/`;
const CACHE = "mangahjalpen-modeller-1";

export const OCR_FILES = [
  [OCR + "onnx/encoder_model_quantized.onnx", 86967767],
  [OCR + "onnx/decoder_model_quantized.onnx", 29627936],
];
const LFM_COMMON = [["config.json", 1566], ["generation_config.json", 137], ["tokenizer_config.json", 92935], ["tokenizer.json", 3296918], ["chat_template.jinja", 1296]];
const LFM_WEIGHTS = {
  gpu: [["onnx/model_q4f16.onnx", 176487], ["onnx/model_q4f16.onnx_data", 312342528]],
  cpu: [["onnx/model_quantized.onnx", 1397193], ["onnx/model_quantized.onnx_data", 387352576]],
};
export const filesFor = engine => [...OCR_FILES, ...[...LFM_COMMON, ...LFM_WEIGHTS[engine]].map(([f, size]) => [LFM + f, size])];

export async function missingFiles(engine) {
  const cache = await caches.open(CACHE), out = [];
  for (const file of filesFor(engine)) if (!await cache.match(file[0])) out.push(file);
  return out;
}

// Strömmar varje fil direkt till lagringen, så att den aldrig ligger hel i minnet.
export async function download(files, onBytes, signal) {
  const cache = await caches.open(CACHE);
  for (const [url, size] of files) {
    const res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error("Servern svarade " + res.status);
    let got = 0;
    const count = new TransformStream({
      transform(chunk, c) { got += chunk.byteLength; onBytes(chunk.byteLength); c.enqueue(chunk); },
      flush() { if (got !== size) throw new Error("Filen blev inte hel"); },
    });
    await cache.put(url, new Response(res.body.pipeThrough(count), { headers: { "content-length": size, "content-type": "application/octet-stream" } }));
  }
}

export async function stored(url) {
  const cache = await caches.open(CACHE);
  return cache.match(url);
}
export const removeModels = () => caches.delete(CACHE);
