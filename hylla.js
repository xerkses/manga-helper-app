// Visar bokhyllan på startsidan: boken man läser nu överst och de andra på hyllan
import { $, el, megabytes } from "./dom.js";

export function showLibrary(books, { onOpen, onMenu }) {
  const [latest, ...others] = books;
  $("start").classList.toggle("has-books", books.length > 0);
  $("latest").hidden = !latest;
  $("latest").replaceChildren(...(latest ? currentBook(latest, onOpen, onMenu) : []));
  $("shelf").hidden = !others.length;
  $("shelf").replaceChildren(...others.map(book => shelfBook(book, onOpen, onMenu)));
  $("books").hidden = !books.length;
  $("booksize").textContent = `${books.length === 1 ? "1 bok" : books.length + " böcker"}, ${megabytes(books.reduce((sum, book) => sum + book.size, 0))}`;
}

const place = book => `Sida ${book.number} av ${book.pages}`;
const cover = book => el("img", { src: book.cover, alt: "" });
const menuButton = (book, onMenu) => el("button", { className: "more", textContent: "…", ariaLabel: `Mer om ${book.name}`, onclick: () => onMenu(book) });

function currentBook(book, onOpen, onMenu) {
  const open = el("button", { className: "open", onclick: () => onOpen(book) },
    cover(book),
    el("span", { className: "about-book" },
      el("small", { textContent: "Fortsätt läsa" }), el("b", { textContent: book.name }), el("small", { textContent: place(book) })));
  return [open, menuButton(book, onMenu)];
}
function shelfBook(book, onOpen, onMenu) {
  return el("li", {},
    el("button", { className: "open", onclick: () => onOpen(book) }, cover(book), el("b", { textContent: book.name }), el("small", { textContent: place(book) })),
    menuButton(book, onMenu));
}
