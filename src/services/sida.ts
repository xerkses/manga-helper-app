// Gör en bild (canvas) av ett foto eller av en sida i en PDF
import { rememberStep } from "./arbetare.ts";
import { el } from "../utils/dom.ts";
import type { Box, GrayImage } from "../types/types.ts";
import type { LoadingTask } from "../vendor/pdfjs/pdf.min.mjs";
import { appUrl } from "../utils/adress.ts";

// Större bilder tar mycket minne utan att texten läses bättre
const PHOTO_PIXELS = 8e6, PDF_PIXELS = 5e6;
const scaleTo = (pixels: number, width: number, height: number) => Math.sqrt(pixels / (width * height));

export async function loadPhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, scaleTo(PHOTO_PIXELS, img.naturalWidth, img.naturalHeight));
    const canvas = el("canvas", { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}

// Ett litet omslag till bokhyllan, som en bildadress
export function makeCover(canvas: HTMLCanvasElement) {
  const width = 320, small = el("canvas", { width, height: Math.round(canvas.height * width / canvas.width) });
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/jpeg", .8);
}

export interface PdfPageImage { canvas: HTMLCanvasElement; pages: number }   // pages är antalet sidor i PDF:en

// Ritar en sida i en PDF. Den öppnas på nytt för varje sida
// och stängs direkt efteråt, så att minnet är fritt när texten ska läsas.
export async function loadPdfPage(file: File, number: number): Promise<PdfPageImage> {
  rememberStep("öppna PDF:en");
  const vendor = appUrl("vendor/pdfjs/");
  let opening: LoadingTask | null = null;
  try {
    const pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = vendor + "pdf.worker.min.mjs";
    // Hämta bara de delar av filen som sidan behöver, för en hel bok kan vara flera hundra MB
    const range = new pdfjs.PDFDataRangeTransport(file.size, null);
    range.requestDataRange = async (begin, end) => {
      try { range.onDataRange(begin, new Uint8Array(await file.slice(begin, end).arrayBuffer())); }
      catch { opening?.destroy(); }   // filen går inte att läsa längre
    };
    opening = pdfjs.getDocument({
      range, disableAutoFetch: true, disableStream: true,
      wasmUrl: vendor + "wasm/", cMapUrl: vendor + "cmaps/", cMapPacked: true,
    });
    const pdf = await opening.promise, page = await pdf.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: scaleTo(PDF_PIXELS, width, height) });
    const canvas = el("canvas", { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    await page.render({ canvas, viewport }).promise;
    return { canvas, pages: pdf.numPages };
  } finally {
    await opening?.destroy();
    rememberStep(null);
  }
}

// En del av sidan i gråskala. box är andelar av sidan.
export function grayArea(canvas: HTMLCanvasElement, box: Box): GrayImage {
  const w = Math.max(1, Math.round(box.w * canvas.width)), h = Math.max(1, Math.round(box.h * canvas.height));
  const area = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  area.drawImage(canvas, -Math.round(box.x * canvas.width), -Math.round(box.y * canvas.height));
  const { data } = area.getImageData(0, 0, w, h), gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = .299 * data[i * 4] + .587 * data[i * 4 + 1] + .114 * data[i * 4 + 2];
  return { gray, w, h };
}
