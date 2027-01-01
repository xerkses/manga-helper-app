// Bokhyllan på enheten (IndexedDB). Uppgifterna om böckerna, själva PDF-filerna och den lästa texten
// ligger för sig, så att hyllan kan visas utan att röra det stora.
const BOOKS = "böcker", FILES = "filer", TEXTS = "texter";

let database = null;
function open() {
  return database ??= new Promise((done, fail) => {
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
async function change(work, mode = "readwrite") {
  const db = await open();
  return new Promise((done, fail) => {
    const transaction = db.transaction([BOOKS, FILES, TEXTS], mode);
    const request = work(transaction.objectStore(BOOKS), transaction.objectStore(FILES), transaction.objectStore(TEXTS));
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
export const removeBook = id => change((books, files, texts) => {
  books.delete(id);
  files.delete(id);
  texts.delete(IDBKeyRange.bound([id, 0], [id, Infinity]));
});
export const removeAllBooks = () => change((books, files, texts) => { books.clear(); files.clear(); texts.clear(); });

// Den lästa texten på en sida: { bubbles, kanji, wordsVersion }
export const saveText = (id, number, text) => change((_, __, texts) => { texts.put(text, [id, number]); });
export const savedText = (id, number) => change((_, __, texts) => texts.get([id, number]), "readonly");
