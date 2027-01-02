// Bokhyllan på enheten (IndexedDB). Uppgifterna om böckerna, själva PDF-filerna och den lästa texten
// ligger för sig, så att hyllan kan visas utan att röra det stora.
import type { Book, SavedText } from "../types/types.ts";
import { PAPER_BOOK, forgetPhotos, paperBook, setPlace, setText, textOf } from "./fysiskbok.ts";

const BOOKS = "böcker", FILES = "filer", TEXTS = "texter";

let database: Promise<IDBDatabase> | null = null;
function open() {
  return database ??= new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open("mangahjalpen", 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore(BOOKS, { keyPath: "id" });
        request.result.createObjectStore(FILES);
      }
      if (oldVersion < 2) request.result.createObjectStore(TEXTS);   // nyckeln är [bokens id, sidnumret]
    };
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  }).then(db => {
    db.onclose = () => { database = null; };   // telefonen kan stänga den när appen ligger i bakgrunden
    db.onversionchange = () => db.close();   // släpp fram en nyare version av appen
    return db;
  }, error => { database = null; throw error; });
}
// Kör work och ger dess svar när allt är sparat. Går något fel ändras ingenting.
type Work<Result> = (books: IDBObjectStore, files: IDBObjectStore, texts: IDBObjectStore) => IDBRequest<Result> | void;
async function change<Result>(work: Work<Result>, mode: IDBTransactionMode = "readwrite") {
  const db = await open();
  return new Promise<Result>((done, fail) => {
    const transaction = db.transaction([BOOKS, FILES, TEXTS], mode);
    const request = work(transaction.objectStore(BOOKS), transaction.objectStore(FILES), transaction.objectStore(TEXTS));
    transaction.oncomplete = () => done(request?.result as Result);
    transaction.onabort = () => fail(transaction.error);
  });
}

// Senast läst först. Den fotade boken är med så länge appen är igång.
export async function listBooks() {
  const saved = await change<Book[]>(books => books.getAll(), "readonly").catch(e => { console.warn(e); return []; });   // går inte i till exempel privat surfning
  const paper = paperBook(), books = paper ? [...saved, paper] : saved;
  return books.sort((a, b) => b.opened - a.opened);
}
export async function saveBook(book: Book, file: File) {
  await navigator.storage?.persist?.();   // ber telefonen att inte rensa hyllan
  await change((books, files) => { files.put(file, book.id); books.put(book); });
}
export const updateBook = async (id: string, changes: Partial<Book>) => id === PAPER_BOOK ? setPlace(changes) : change(books => {
  const request = books.get(id);
  request.onsuccess = () => { if (request.result) books.put({ ...request.result, ...changes }); };
});
export const bookFile = (id: string) => change<File | undefined>((_, files) => files.get(id), "readonly");
export const removeBook = async (id: string) => id === PAPER_BOOK ? forgetPhotos() : change((books, files, texts) => {
  books.delete(id);
  files.delete(id);
  texts.delete(IDBKeyRange.bound([id, 0], [id, Infinity]));
});
export function removeAllBooks() {
  forgetPhotos();
  return change((books, files, texts) => { books.clear(); files.clear(); texts.clear(); });
}

// Den lästa texten på en sida. För en fysisk bok finns den bara i minnet.
const READ_VERSION = 4;   // höj när läsningen av sidor blir bättre, så läses gamla sidor på nytt
export const saveText = async (id: string, number: number, text: SavedText) =>
  id === PAPER_BOOK ? setText(number, text) : change((_, __, texts) => { texts.put({ ...text, readVersion: READ_VERSION }, [id, number]); });
export const removeText = async (id: string, number: number) =>
  id === PAPER_BOOK ? setText(number) : change((_, __, texts) => { texts.delete([id, number]); });
// Ger undefined för sidor som är olästa eller lästa på ett äldre sätt. Sidor med användarens rättningar behålls alltid.
export async function savedText(id: string, number: number) {
  if (id === PAPER_BOOK) return textOf(number);
  const text = await change<SavedText | undefined>((_, __, texts) => texts.get([id, number]), "readonly");
  const isUsable = text?.readVersion === READ_VERSION || text?.bubbles.some(b => b.edited);
  return isUsable ? text : undefined;
}
