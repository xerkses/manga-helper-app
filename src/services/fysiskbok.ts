// Fysiska böcker som man fotar medan man läser. De ligger i bokhyllan som andra böcker, men har foton i stället för en fil.
// Den öppna bokens sidor finns också i minnet.
import { findPage, flatSize, flatten, type Corners } from "../layout/boksida.ts";
import type { Book, SavedText } from "../types/types.ts";
import { el } from "../utils/dom.ts";
import { change, changeBook } from "./databas.ts";
import { loadPhoto, makeCover } from "./sida.ts";

const PREFIX = "fotad-", NAME = "Fotad bok ";   // början på böckernas id och namn
const SEARCH_SIZE = 320;   // sidan letas upp i en liten bild, för det ska gå fort medan kameran rör sig
const SPREAD_PIXELS = 8e6, PAGE_PIXELS = 5e6;

interface Page { key: number; photo: Blob; text?: SavedText }   // key är sidans namn i databasen och ändras aldrig, till skillnad från sidnumret
let openId = "";
let pages: Page[] = [];

export const isPaperBook = (id: string) => id.startsWith(PREFIX);
export const pageCount = () => pages.length;
export const photoOf = (number: number) => pages[number - 1].photo;
export const textOf = (id: string, number: number) => id === openId ? pages[number - 1]?.text : undefined;

// ---- Ändra och spara ----
// Det som står om sidorna i bokhyllan
const pageFacts = () => ({ pages: pages.length, photos: pages.map(page => page.key), size: pages.reduce((sum, page) => sum + page.photo.size, 0) });
function addPages(photos: Blob[]) {
  const next = Math.max(0, ...pages.map(page => page.key)) + 1, added = photos.map((photo, i): Page => ({ key: next + i, photo }));
  pages.push(...added);
  return added;
}
// Börjar en ny bok, som får numret efter det högsta av books. saved är falskt om den inte gick att spara.
export async function createPaperBook(photos: Blob[], books: Book[]) {
  const highest = Math.max(0, ...books.filter(book => isPaperBook(book.id)).map(book => Number(book.name.slice(NAME.length))));
  const first = await loadPhoto(photos[0]), cover = makeCover(first);
  first.width = first.height = 0;
  openId = PREFIX + crypto.randomUUID();
  pages = [];
  const added = addPages(photos), book: Book = { id: openId, name: NAME + (highest + 1), cover, number: 1, opened: Date.now(), ...pageFacts() };
  await navigator.storage?.persist?.();   // ber telefonen att inte rensa hyllan
  const saved = await succeeds(change((books, files) => {
    for (const { key, photo } of added) files.put(photo, [book.id, key]);
    books.put(book);
  }));
  return { book, saved };
}
export async function openPaperBook({ id, photos = [] }: Book) {
  pages = [];
  const found = await Promise.all(photos.map(async (key): Promise<Page | null> => {
    const photo = await change<Blob | undefined>((_, files) => files.get([id, key]), "readonly");
    const text = await change<SavedText | undefined>((_, __, texts) => texts.get([id, key]), "readonly");
    return photo ? { key, photo, text } : null;
  }));
  openId = id;
  pages = found.filter(page => page !== null);
}
// Lägger till sidor sist i den öppna boken. Ger falskt om de inte gick att spara.
export function addPhotos(photos: Blob[]) {
  const id = openId, added = addPages(photos), facts = pageFacts();
  return succeeds(change((books, files) => {
    for (const { key, photo } of added) files.put(photo, [id, key]);
    changeBook(books, id, facts);
  }));
}
export function removePhoto(number: number) {
  const id = openId, [{ key }] = pages.splice(number - 1, 1), facts = pageFacts();
  return succeeds(change((books, files, texts) => {
    files.delete([id, key]);
    texts.delete([id, key]);
    changeBook(books, id, facts);
  }));
}
export async function setText(id: string, number: number, text?: SavedText) {
  const page = pages[number - 1];
  if (id !== openId || !page) return;   // boken kan ha stängts under tiden
  page.text = text;
  await change((_, __, texts) => { if (text) texts.put(text, [id, page.key]); else texts.delete([id, page.key]); });
}
const succeeds = (saving: Promise<unknown>) => saving.then(() => true, e => { console.warn(e); return false; });

// Boksidans hörn i kamerabilden, som andelar av den. Ger null om ingen sida syns.
export function findPageIn(image: CanvasImageSource, width: number, height: number) {
  const scale = SEARCH_SIZE / Math.max(width, height), w = Math.round(width * scale), h = Math.round(height * scale);
  const context = el("canvas", { width: w, height: h }).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, w, h);
  return findPage(context.getImageData(0, 0, w, h));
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
