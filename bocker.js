// Bokhyllan på enheten (IndexedDB). Uppgifterna om böckerna och själva PDF-filerna ligger för sig,
// så att hyllan kan visas utan att röra de stora filerna.
const BOOKS = "böcker", FILES = "filer";

let database = null;
function open() {
  return database ??= new Promise((done, fail) => {
    const request = indexedDB.open("mangahjalpen", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(BOOKS, { keyPath: "id" });
      request.result.createObjectStore(FILES);
    };
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  }).then(db => {
    db.onclose = () => { database = null; };   // telefonen kan stänga den när appen ligger i bakgrunden
    return db;
  }, error => { database = null; throw error; });
}
// Kör work och ger dess svar när allt är sparat. Går något fel ändras ingenting.
async function change(work, mode = "readwrite") {
  const db = await open();
  return new Promise((done, fail) => {
    const transaction = db.transaction([BOOKS, FILES], mode);
    const request = work(transaction.objectStore(BOOKS), transaction.objectStore(FILES));
    transaction.oncomplete = () => done(request?.result);
    transaction.onabort = () => fail(transaction.error);
  });
}

// Senast läst först
export async function listBooks() {
  const books = await change(books => books.getAll(), "readonly");
  return books.sort((a, b) => b.opened - a.opened);
}
// book: { id, name, size, cover, number, pages, opened }, där number är sidan man är på
export async function saveBook(book, file) {
  await navigator.storage?.persist?.();   // ber telefonen att inte rensa hyllan
  await change((books, files) => { files.put(file, book.id); books.put(book); });
}
export const updateBook = (id, changes) => change(books => {
  const request = books.get(id);
  request.onsuccess = () => { if (request.result) books.put({ ...request.result, ...changes }); };
});
export const bookFile = id => change((_, files) => files.get(id), "readonly");
export const removeBook = id => change((books, files) => { books.delete(id); files.delete(id); });
export const removeAllBooks = () => change((books, files) => { books.clear(); files.clear(); });
