// Bygger det som visas om orden: färgad text, en ruta per tecken och ett kort per ord
import { el, japanese } from "./dom.js";
import { latin, script, sounds } from "./kana.js";
import { splitReading } from "./kanjilasning.js";
import { listenButton } from "./rost.js";
import { showBig } from "./stortecken.js";

const SCRIPTS = { kanji: "Kanji", hiragana: "Hiragana", katakana: "Katakana" };

// Färgar varje tecken efter sort. Tryck på ett tecken visar det stort.
function colored(text, word, kanji) {
  return [...text].map(c => {
    const type = script(c);
    if (!type) return c;
    const about = kanji[c] ? shortMeaning(c, kanji) : soundIn(word, c) ?? latin(c);
    return el("span", { className: type, textContent: c, onclick: () => showBig(c, [about, SCRIPTS[type]]) });
  });
}
// は, へ och を låter annorlunda som partikel. Ger null för alla andra tecken.
function soundIn(word, c) {
  if (c === "は" && word.hasWa) return "wa";
  return word.kind === "partikel" && word.text === c ? latin(word.reading) : null;
}
const shortMeaning = (c, kanji) => kanji[c]?.meaning.split("; ").slice(0, 2).join(", ");

// Hela repliken, med läsningen ovanför kanji och en rad per spalt i boken
export function sentence(words, kanji) {
  return words.flatMap(word => word.newLine ? [el("br"), ...withReading(word, kanji)] : withReading(word, kanji));
}
const withReading = (word, kanji) => word.ruby.flatMap(([text, reading]) =>
  reading ? [el("ruby", {}, ...colored(text, word, kanji), el("rt", { textContent: reading }))] : colored(text, word, kanji));
export function legend() {
  return el("p", { className: "legend" }, ...Object.entries(SCRIPTS).map(([type, name]) => el("span", { className: type, textContent: name })));
}

export function wordList(words, kanji) {
  return el("ol", { className: "words" }, ...words.filter(word => word.text).map(word => wordCard(word, kanji)));
}

function wordCard(word, kanji) {
  const card = el("li", {},
    el("p", { className: "word" }, el("span", { lang: "ja" }, ...colored(word.text, word, kanji)), " ", el("small", { textContent: word.kind })),
    el("p", { className: "yomi" }, japanese(word.reading), " ", el("b", { textContent: latin(word.reading) }),
      listenButton(word.reading, `Lyssna på ${word.text}`)),
    ...signs(word, kanji));
  if (word.base) card.append(el("p", { className: "from" }, "Grundform: ", japanese(withNote(word.base, word.baseReading))));
  card.append(...meanings(word));
  if (word.endings.length) card.append(endings(word));
  const known = word.kanji.filter(c => kanji[c]);
  if (known.length) card.append(kanjiDetails(known, kanji));
  return card;
}
const withNote = (text, note) => note ? `${text}（${note}）` : text;

// En ruta per tecken: tecknet, hur det låter, vilken sort det är och vad en kanji betyder
function signs(word, kanji) {
  const together = [];   // läsningar som inte går att dela upp på tecknen, som otona för 大人
  const tiles = word.ruby.flatMap(([text, reading]) => {
    if (!reading) return kanaSigns(text, word);
    const parts = splitReading(text, reading, kanji);
    if (!parts) together.push(`${text} läses som en helhet: ${latin(reading)}.`);
    return [...text].map((c, i, all) => sign(c, parts && latin(parts[i]), "", meaningOf(c, all[i - 1], kanji)));
  });
  return [el("ul", { className: "signs" }, ...tiles), ...together.map(text => el("p", { className: "from", textContent: text }))];
}
function meaningOf(c, before, kanji) {
  return c === "々" ? { text: `upprepar ${before}`, lang: "sv" } : { text: shortMeaning(c, kanji), lang: "en" };
}
function kanaSigns(text, word) {
  return sounds(text).filter(s => script(s.text[0])).map(s => sign(s.text, soundIn(word, s.text) ?? s.sound, s.note));
}
function sign(text, sound, note, meaning) {
  const type = script(text[0]), kind = note ? `${SCRIPTS[type]}, ${note}` : SCRIPTS[type];
  const tile = el("button", { onclick: () => showBig(text, [sound, kind, meaning?.text]) },
    el("b", { lang: "ja", className: type, textContent: text }),
    el("span", { textContent: sound || "–" }),
    el("small", { textContent: kind }));
  if (meaning?.text) tile.append(el("span", { className: "means", lang: meaning.lang, textContent: meaning.text }));
  return el("li", {}, tile);
}

function meanings(word) {
  if (!word.meanings.length) return [el("p", { textContent: "Finns inte i ordlistan. Det kan vara ett namn, ett ljud eller ett läsfel." })];
  const items = word.meanings.map(meaning => {
    const item = el("li", { lang: meaning.sv ? "sv" : "en" }, meaning.text);
    if (meaning.tags.length) item.append(" ", el("small", { lang: "sv", textContent: meaning.tags.join(", ") }));
    return item;
  });
  const first = el("ul", { className: items.length > 1 ? "" : "one" }, ...items.slice(0, 3));
  if (items.length <= 3) return [first];
  return [first, el("details", {}, el("summary", { textContent: "Fler betydelser" }), el("ul", {}, ...items.slice(3)))];
}

function endings(word) {
  return el("dl", {}, ...word.endings.flatMap(([text, meaning, base]) =>
    [el("dt", { lang: "ja", textContent: withNote(text, base) }), el("dd", { textContent: meaning })]));
}

function kanjiDetails(chars, kanji) {
  const rows = chars.map(c => {
    const { meaning, on, kun } = kanji[c], about = el("div", {}, el("span", { lang: "en", textContent: meaning }));
    if (on) about.append(el("small", {}, "Kinesisk läsning: ", japanese(on)));
    if (kun) about.append(el("small", {}, "Japansk läsning: ", japanese(kun)));
    return el("div", { className: "about" }, el("b", { lang: "ja", textContent: c }), about);
  });
  return el("details", {}, el("summary", {}, "Mer om kanji: ", japanese(chars.join(" "))), ...rows);
}
