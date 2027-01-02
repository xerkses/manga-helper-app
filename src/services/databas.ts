// Databasen på enheten (IndexedDB). Uppgifterna om böckerna, själva filerna och den lästa texten ligger för sig,
// så att hyllan kan visas utan att röra det stora.
import type { Book } from "../types/types.ts";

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
export async function change<Result>(work: Work<Result>, mode: IDBTransactionMode = "readwrite") {
  const db = await open();
  return new Promise<Result>((done, fail) => {
    const transaction = db.transaction([BOOKS, FILES, TEXTS], mode);
    const request = work(transaction.objectStore(BOOKS), transaction.objectStore(FILES), transaction.objectStore(TEXTS));
    transaction.oncomplete = () => done(request?.result as Result);
    transaction.onabort = () => fail(transaction.error);
  });
}

// Ändrar några av uppgifterna om en bok, om den finns kvar
export function changeBook(books: IDBObjectStore, id: string, changes: Partial<Book>) {
  const request = books.get(id);
  request.onsuccess = () => { if (request.result) books.put({ ...request.result, ...changes }); };
}
