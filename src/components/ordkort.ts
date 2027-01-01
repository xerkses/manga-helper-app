// Bygger det som visas om orden: färgad text, en ruta per tecken och ett kort per ord
import { el, japanese } from "../utils/dom.ts";
import { latin, script, sounds, type Script } from "../language/kana.ts";
import { splitReading } from "../language/kanjilasning.ts";
import { listenButton } from "./rost.ts";
import { showBig } from "./stortecken.ts";
import { isWord } from "../language/arord.ts";
import type { KanjiMap, Part, Word } from "../types/types.ts";

const SCRIPTS: Record<Script, string> = { kanji: "Kanji", hiragana: "Hiragana", katakana: "Katakana" };

// Färgar varje tecken efter sort. Tryck på ett tecken visar det stort.
function colored(text: string, word: Part, kanji: KanjiMap) {
  return [...text].map(c => {
    const type = script(c);
    if (!type) return c;
    const about = kanji[c] ? shortMeaning(c, kanji) : soundIn(word, c) ?? latin(c);
    return el("span", { className: type, textContent: c, onclick: () => showBig(c, [about, SCRIPTS[type]]) });
  });
}
// は, へ och を låter annorlunda som partikel. Ger null för alla andra tecken.
function soundIn(word: Part, c: string) {
  if (!isWord(word)) return null;
  if (c === "は" && word.hasWa) return "wa";
  return word.kind === "partikel" && word.text === c ? latin(word.reading) : null;
}
const shortMeaning = (c: string, kanji: KanjiMap) => kanji[c]?.meaning.split("; ").slice(0, 2).join(", ");

// Hela repliken, med läsningen ovanför kanji och en rad per spalt i boken
export function sentence(words: Part[], kanji: KanjiMap) {
  return words.flatMap(word => word.newLine ? [el("br"), ...withReading(word, kanji)] : withReading(word, kanji));
}
const withReading = (word: Part, kanji: KanjiMap): (Node | string)[] => word.ruby.flatMap(([text, reading]) =>
  reading ? [el("ruby", {}, ...colored(text, word, kanji), el("rt", { textContent: reading }))] : colored(text, word, kanji));
export function legend() {
  return el("p", { className: "legend" }, ...Object.entries(SCRIPTS).map(([type, name]) => el("span", { className: type, textContent: name })));
}

// onReplace anropas när användaren tar appens förslag på ett felläst ord
type Replace = (wrong: string, right: string) => void;
export function wordList(words: Part[], kanji: KanjiMap, onReplace: Replace) {
  return el("ol", { className: "words" }, ...words.filter(isWord).map(word => wordCard(word, kanji, onReplace)));
}

// En rad med ordet, uttalet och betydelsen. Tryck på den för tecknen och resten.
function wordCard(word: Word, kanji: KanjiMap, onReplace: Replace) {
  const card = el("details", {},
    el("summary", { className: "word" }, el("span", { lang: "ja" }, ...onlyColors(word.text)),
      el("b", { textContent: latin(word.reading) }), inShort(word)),
    el("small", { textContent: word.kind }),
    el("p", { className: "yomi" }, japanese(word.reading), " ", el("b", { textContent: latin(word.reading) }),
      listenButton(word.reading, `Lyssna på ${word.text}`)),
    ...signs(word, kanji));
  if (word.base) card.append(el("p", { className: "from" }, "Grundform: ", japanese(withNote(word.base, word.baseReading))));
  card.append(...meanings(word));
  if (word.maybe) card.append(...suggestion(word.text, word.maybe, onReplace));
  if (word.endings.length) card.append(endings(word));
  const known = word.kanji.filter(c => kanji[c]);
  if (known.length) card.append(kanjiDetails(known, kanji));
  return el("li", {}, card);
}
// Utan tryck på tecknen, för hela raden är en knapp
const onlyColors = (text: string) => [...text].map(c => el("span", { className: script(c) ?? "", textContent: c }));
function suggestion(wrong: string, maybe: { text: string; meaning: string }, onReplace: Replace) {
  return [
    el("p", {}, "Jämför med bilden. Kan det stå ", japanese(maybe.text), "? Det betyder ”", el("span", { lang: "en", textContent: maybe.meaning }), "”."),
    el("button", { onclick: () => onReplace(wrong, maybe.text) }, "Byt till ", japanese(maybe.text)),
  ];
}
function inShort(word: Word) {
  if (word.maybe) return el("span", { className: "short" }, "okänt ord, kanske ", japanese(word.maybe.text));
  const [first, second] = word.meanings;
  if (!first) return el("span", { className: "short", textContent: "finns inte i ordlistan" });
  const text = first.sv || !second || second.sv ? first.text : `${first.text}, ${second.text}`;
  return el("span", { className: "short", lang: first.sv ? "sv" : "en", textContent: text });
}
const withNote = (text: string, note: string) => note ? `${text}（${note}）` : text;

// En ruta per tecken: tecknet, hur det låter, vilken sort det är och vad en kanji betyder
function signs(word: Word, kanji: KanjiMap) {
  const together: string[] = [];   // läsningar som inte går att dela upp på tecknen, som otona för 大人
  const tiles = word.ruby.flatMap(([text, reading]) => {
    if (!reading) return kanaSigns(text, word);
    const parts = splitReading(text, reading, kanji);
    if (!parts) together.push(`${text} läses som en helhet: ${latin(reading)}.`);
    return [...text].map((c, i, all) => sign(c, parts ? latin(parts[i]) : "", "", meaningOf(c, all[i - 1], kanji)));
  });
  return [el("ul", { className: "signs" }, ...tiles), ...together.map(text => el("p", { className: "from", textContent: text }))];
}
interface SignMeaning { text?: string; lang: string }
function meaningOf(c: string, before: string, kanji: KanjiMap): SignMeaning {
  return c === "々" ? { text: `upprepar ${before}`, lang: "sv" } : { text: shortMeaning(c, kanji), lang: "en" };
}
function kanaSigns(text: string, word: Word) {
  return sounds(text).filter(s => script(s.text[0])).map(s => sign(s.text, soundIn(word, s.text) ?? s.sound, s.note));
}
function sign(text: string, sound: string, note = "", meaning?: SignMeaning) {
  const type = script(text[0]) as Script, kind = note ? `${SCRIPTS[type]}, ${note}` : SCRIPTS[type];
  const tile = el("button", { onclick: () => showBig(text, [sound, kind, meaning?.text]) },
    el("b", { lang: "ja", className: type, textContent: text }),
    el("span", { textContent: sound || "–" }),
    el("small", { textContent: kind }));
  if (meaning?.text) tile.append(el("span", { className: "means", lang: meaning.lang, textContent: meaning.text }));
  return el("li", {}, tile);
}

function meanings(word: Word): HTMLElement[] {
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

function endings(word: Word) {
  return el("dl", {}, ...word.endings.flatMap(([text, meaning, base]) =>
    [el("dt", { lang: "ja", textContent: withNote(text, base) }), el("dd", { textContent: meaning })]));
}

function kanjiDetails(chars: string[], kanji: KanjiMap) {
  const rows = chars.map(c => {
    const { meaning, on, kun } = kanji[c], about = el("div", {}, el("span", { lang: "en", textContent: meaning }));
    if (on) about.append(el("small", {}, "Kinesisk läsning: ", japanese(on)));
    if (kun) about.append(el("small", {}, "Japansk läsning: ", japanese(kun)));
    return el("div", { className: "about" }, el("b", { lang: "ja", textContent: c }), about);
  });
  return el("details", {}, el("summary", {}, "Mer om kanji: ", japanese(chars.join(" "))), ...rows);
}
