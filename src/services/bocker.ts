// Bokhyllan på enheten: böckerna och den lästa texten. Sidorna i fotade böcker sköts av fysiskbok.ts.
import type { Book, SavedText } from "../types/types.ts";
import { change, changeBook } from "./databas.ts";
import { isPaperBook, setText, textOf } from "./fysiskbok.ts";

// Senast läst först
export async function listBooks() {
  const books = await change<Book[]>(books => books.getAll(), "readonly").catch(e => { console.warn(e); return []; });   // går inte i till exempel privat surfning
  return books.sort((a, b) => b.opened - a.opened);
}
export async function saveBook(book: Book, file: File) {
  await navigator.storage?.persist?.();   // ber telefonen att inte rensa hyllan
  await change((books, files) => { files.put(file, book.id); books.put(book); });
}
export const updateBook = (id: string, changes: Partial<Book>) => change(books => changeBook(books, id, changes));
export const bookFile = (id: string) => change<File | undefined>((_, files) => files.get(id), "readonly");
export const removeBook = (id: string) => change((books, files, texts) => {
  const pages = IDBKeyRange.bound([id, 0], [id, Infinity]);
  books.delete(id);
  files.delete(id);
  files.delete(pages);   // fotona i en fotad bok
  texts.delete(pages);
});
export const removeAllBooks = () => change((books, files, texts) => { books.clear(); files.clear(); texts.clear(); });

// Den lästa texten på en sida
const READ_VERSION = 4;   // höj när läsningen av sidor blir bättre, så läses gamla sidor på nytt
export async function saveText(id: string, number: number, text: SavedText) {
  const saved = { ...text, readVersion: READ_VERSION };
  await (isPaperBook(id) ? setText(id, number, saved) : change((_, __, texts) => { texts.put(saved, [id, number]); }));
}
export const removeText = async (id: string, number: number) =>
  isPaperBook(id) ? setText(id, number) : change((_, __, texts) => { texts.delete([id, number]); });
// Ger undefined för sidor som är olästa eller lästa på ett äldre sätt. Sidor med användarens rättningar behålls alltid.
export async function savedText(id: string, number: number) {
  const text = isPaperBook(id) ? textOf(id, number)
    : await change<SavedText | undefined>((_, __, texts) => texts.get([id, number]), "readonly");
  const isUsable = text?.readVersion === READ_VERSION || text?.bubbles.some(b => b.edited);
  return isUsable ? text : undefined;
}
