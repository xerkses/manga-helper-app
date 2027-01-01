// Visar bokhyllan på startsidan: boken man läser nu överst och de andra på hyllan
import { $, el, megabytes } from "../utils/dom.ts";
import type { Book } from "../types/types.ts";

interface Actions { onOpen(book: Book): void; onMenu(book: Book): void }

export function showLibrary(books: Book[], actions: Actions) {
  const latest = books.at(0), others = books.slice(1);
  $("start").classList.toggle("has-books", books.length > 0);
  $("latest").hidden = !latest;
  $("latest").replaceChildren(...(latest ? currentBook(latest, actions) : []));
  $("shelf").hidden = !others.length;
  $("shelf").replaceChildren(...others.map(book => shelfBook(book, actions)));
  $("books").hidden = !books.length;
  const count = books.length === 1 ? "1 bok" : books.length + " böcker";
  $("booksize").textContent = `${count}, ${megabytes(books.reduce((sum, book) => sum + book.size, 0))}`;
}

const place = (book: Book) => `Sida ${book.number} av ${book.pages}`;
const cover = (book: Book) => el("img", { src: book.cover, alt: "" });
const menuButton = (book: Book, onMenu: Actions["onMenu"]) =>
  el("button", { className: "more", textContent: "…", ariaLabel: `Mer om ${book.name}`, onclick: () => onMenu(book) });

function currentBook(book: Book, { onOpen, onMenu }: Actions) {
  const open = el("button", { className: "open", onclick: () => onOpen(book) },
    cover(book),
    el("span", { className: "about-book" },
      el("small", { textContent: "Fortsätt läsa" }), el("b", { textContent: book.name }), el("small", { textContent: place(book) })));
  return [open, menuButton(book, onMenu)];
}
function shelfBook(book: Book, { onOpen, onMenu }: Actions) {
  return el("li", {},
    el("button", { className: "open", onclick: () => onOpen(book) },
      cover(book), el("b", { textContent: book.name }), el("small", { textContent: place(book) })),
    menuButton(book, onMenu));
}
