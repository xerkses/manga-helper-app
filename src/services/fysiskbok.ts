// En fysisk bok som man fotar medan man läser. Den ligger i bokhyllan tills appen startas om,
// för fotona och texten finns bara i minnet.
import { findPage, flatSize, flatten, type Corners } from "../layout/boksida.ts";
import type { Book, SavedText } from "../types/types.ts";
import { el } from "../utils/dom.ts";
import { loadPhoto, makeCover } from "./sida.ts";

export const PAPER_BOOK = "fysisk bok";   // används som bokens id
const SEARCH_SIZE = 320;   // sidan letas upp i en liten bild, för det ska gå fort medan kameran rör sig
const SPREAD_PIXELS = 8e6, PAGE_PIXELS = 5e6;

interface Page { photo: Blob; text?: SavedText }
let pages: Page[] = [];
let cover = "";
let place = { number: 1, opened: 0 };

// Boken så som den visas i bokhyllan, eller null om ingen är fotad
export const paperBook = (): Book | null => pages.length
  ? { id: PAPER_BOOK, name: "Fotad bok", size: pages.reduce((sum, page) => sum + page.photo.size, 0), cover, pages: pages.length, ...place } : null;
export const setPlace = (changes: Partial<Book>) => { place = { number: changes.number ?? place.number, opened: changes.opened ?? place.opened }; };

export const pageCount = () => pages.length;
export const photoOf = (number: number) => pages[number - 1].photo;
export async function addPhotos(photos: Blob[]) {
  if (!pages.length) {
    const first = await loadPhoto(photos[0]);
    cover = makeCover(first);
    first.width = first.height = 0;
    place = { number: 1, opened: Date.now() };
  }
  pages.push(...photos.map(photo => ({ photo })));
}
export const removePhoto = (number: number) => { pages.splice(number - 1, 1); };
export const forgetPhotos = () => { pages = []; };
export const textOf = (number: number) => pages[number - 1]?.text;
export function setText(number: number, text?: SavedText) {
  const page = pages[number - 1];
  if (page) page.text = text;   // boken kan ha stängts under tiden
}

// Boksidans hörn i kamerabilden, som andelar av den. Ger null om ingen sida syns.
export function findPageIn(image: CanvasImageSource, width: number, height: number) {
  const scale = SEARCH_SIZE / Math.max(width, height), w = Math.round(width * scale), h = Math.round(height * scale);
  const context = el("canvas", { width: w, height: h }).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, w, h);
  const { data } = context.getImageData(0, 0, w, h);
  return findPage({ gray: Uint8Array.from({ length: w * h }, (_, i) => .299 * data[i * 4] + .587 * data[i * 4 + 1] + .114 * data[i * 4 + 2]), w, h });
}
// Beskär och rätar upp sidan. Ett uppslag delas i två, med högersidan först. Syns ingen sida används hela bilden.
export function cutOutPages(photo: HTMLCanvasElement) {
  const found = findPageIn(photo, photo.width, photo.height), flat = found ? flattened(photo, found) : photo;
  if (!found || flat.width <= flat.height) return Promise.all([toBlob(flat)]);
  const half = Math.round(flat.width / 2);
  return Promise.all([half, 0].map(left => {
    const side = el("canvas", { width: half, height: flat.height });
    side.getContext("2d")!.drawImage(flat, -left, 0);
    return toBlob(side);
  }));
}
function flattened(photo: HTMLCanvasElement, found: Corners) {
  const corners = found.map(({ x, y }) => ({ x: x * photo.width, y: y * photo.height })) as Corners;
  const shape = flatSize(corners, Infinity), { w, h } = flatSize(corners, shape.w > shape.h ? SPREAD_PIXELS : PAGE_PIXELS);
  const flat = el("canvas", { width: w, height: h }), context = flat.getContext("2d")!, image = context.createImageData(w, h);
  flatten(photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height), corners, image);
  context.putImageData(image, 0, 0);
  return flat;
}
async function toBlob(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/jpeg", .92));
  canvas.width = canvas.height = 0;   // släpper bildminnet direkt
  if (!blob) throw Error("Bilden gick inte att spara i minnet");
  return blob;
}
