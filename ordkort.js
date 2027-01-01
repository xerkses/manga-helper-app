// Bygger det som visas om orden: färgad text, en ruta per tecken och ett kort per ord
import { el, japanese } from "./dom.js";
import { latin, script, sounds } from "./kana.js";
import { splitReading } from "./kanjilasning.js";
import { listenButton } from "./rost.js";

const SCRIPTS = { kanji: "Kanji", hiragana: "Hiragana", katakana: "Katakana" };

// Färgar kanji, hiragana och katakana var för sig. Tecken av samma sort hålls ihop.
function colored(text) {
  const runs = [];
  for (const c of text) {
    const type = script(c), last = runs.at(-1);
    if (last?.type === type) last.text += c; else runs.push({ type, text: c });
  }
  return runs.map(run => el("span", { className: run.type, textContent: run.text }));
}

// Hela repliken, med läsningen ovanför kanji och en rad per spalt i boken
export function sentence(words) {
  return words.flatMap(word => word.newLine ? [el("br"), ...withReading(word)] : withReading(word));
}
const withReading = word => word.ruby.flatMap(([text, reading]) =>
  reading ? [el("ruby", {}, ...colored(text), el("rt", { textContent: reading }))] : colored(text));
export function legend() {
  return el("p", { className: "legend" }, ...Object.entries(SCRIPTS).map(([type, name]) => el("span", { className: type, textContent: name })));
}

export function wordList(words, kanji) {
  return el("ol", { className: "words" }, ...words.filter(word => word.text).map(word => wordCard(word, kanji)));
}

function wordCard(word, kanji) {
  const card = el("li", {},
    el("p", { className: "word" }, el("span", { lang: "ja" }, ...colored(word.text)), " ", el("small", { textContent: word.kind })),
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
  if (c === "々") return el("span", { className: "means", textContent: `upprepar ${before}` });
  const meanings = kanji[c]?.meaning.split("; ").slice(0, 2).join(", ");
  return meanings && el("span", { className: "means", lang: "en", textContent: meanings });
}
function kanaSigns(text, word) {
  const isParticle = word.kind === "partikel" && word.text.length === 1;   // へ läses e och を läses o som partikel
  const sound = s => isParticle ? latin(word.reading) : word.hasWa && s.text === "は" ? "wa" : s.sound;
  return sounds(text).filter(s => script(s.text[0])).map(s => sign(s.text, sound(s), s.note));
}
function sign(text, sound, note, meaning) {
  const type = script(text[0]);
  return el("li", {},
    el("b", { lang: "ja", className: type, textContent: text }),
    el("span", { textContent: sound || "–" }),
    el("small", { textContent: note ? `${SCRIPTS[type]}, ${note}` : SCRIPTS[type] }),
    meaning || "");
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
