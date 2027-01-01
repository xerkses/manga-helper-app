// Delar upp en replik i ord och förklarar varje ord. Kuromoji delar upp texten i små bitar (tokens);
// här sätts böjningar ihop med sitt verb till grupper, och varje grupp blir ett förklarat ord.
import { ENDINGS, FORMS, IMPERATIVE, KINDS, PARTICLES, SLANG_NOTE, SMALL } from "./grammatik.js";
import { hasKanji, hiragana, isJapanese, ruby } from "./kana.js";
import { dictionaryForms, lookUp } from "./ordbok.js";

const textOf = tokens => tokens.map(t => t.surface_form).join("");
const isVerbal = t => t.pos === "動詞" || t.pos === "形容詞";
const isPast = t => t.pos === "助動詞" && t.conjugated_type === "特殊・タ";   // た, och だ i 飲んだ
const isCommand = t => t.conjugated_form.startsWith("命令");

// ---- Dela upp i bitar ----
// Talspråk som Kuromoji delar fel klipps ut innan resten delas upp
const SLANG = {
  "うるせえ": "うるさい", "うるせぇ": "うるさい", "すげえ": "すごい", "すげぇ": "すごい", "やべえ": "やばい", "やべぇ": "やばい",
  "ひでえ": "ひどい", "ひでぇ": "ひどい", "つええ": "つよい",
};
const EXCLAMATIONS = ["ったく", "もォ", "もぉ"];
const YATSU = "(?<![おはア-ヶ])やつ(?=ない|ねえ|だ|が|は|を|も|に|の|ら|$|[…！？!?])";   // やつ som eget ord, inte i おやつ
const CUT_OUT = new RegExp(`(${[...Object.keys(SLANG), ...EXCLAMATIONS, YATSU].join("|")})`);

const makeToken = (text, base, pos, kind) =>
  ({ surface_form: text, basic_form: base, reading: text, pos, pos_detail_1: kind, conjugated_form: "*" });

export function splitText(text, tokenizer) {
  // split med en grupp i mönstret tar med det utklippta: på udda platser
  return text.normalize("NFC").split(CUT_OUT).flatMap((part, i) => {
    if (!part) return [];
    if (SLANG[part]) return [{ ...makeToken(part, SLANG[part], "形容詞", "自立"), slang: true }];
    if (i % 2) return [makeToken(part, part, part === "やつ" ? "名詞" : "感動詞", "一般")];
    return tokenizer.tokenize(part).flatMap(splitSugiyo).map(useNihon);
  });
}
// 甘すぎよ är すぎ + よ, inte en uppmaning
function splitSugiyo(t) {
  if (t.surface_form !== "すぎよ") return [t];
  return [
    { ...t, surface_form: "すぎ", reading: "スギ", conjugated_form: "連用形" },
    { ...makeToken("よ", "よ", "助詞", "終助詞"), reading: "ヨ" },
  ];
}

// Kuromoji läser 日本 som にっぽん, men にほん är det vanliga
const useNihon = t => t.surface_form.includes("日本") ? { ...t, reading: t.reading?.replace("ニッポン", "ニホン") } : t;

// ---- Sätt ihop till ord ----
const CONNECTING = ["て", "で", "ば", "ても", "でも", "ちゃ", "じゃ", "ながら", "たり", "だり"];

// Är biten t en fortsättning på verbet eller adjektivet som gruppen börjar med?
function continues(group, t) {
  if (!isVerbal(group[0])) return false;
  if (t.pos === "助動詞") return isPast(t) || !["だ", "です", "らしい"].includes(t.basic_form) || group.at(-1).basic_form === "ます";
  if (t.pos === "助詞") return t.pos_detail_1 === "接続助詞" && CONNECTING.includes(t.surface_form);
  if (t.pos === "名詞") return t.pos_detail_1 === "接尾" && ["さ", "そう"].includes(t.surface_form);
  return t.pos === "動詞" && t.pos_detail_1 === "接尾" || isVerbal(t) && t.pos_detail_1 === "非自立";
}

export function groupTokens(tokens) {
  const groups = [];
  for (let i = 0; i < tokens.length;) {
    const last = groups.at(-1);
    if (last && continues(last, tokens[i])) { last.push(tokens[i]); i++; continue; }
    const size = smallWordSize(tokens.slice(i, i + 4), last);
    groups.push(tokens.slice(i, i + size));
    i += size;
  }
  return groups;
}
// Småord som består av flera bitar, som だった, じゃない och んだ. Ger antalet bitar.
function smallWordSize(tokens, before) {
  if (tokens[0].surface_form === "じゃ" && before && isVerbal(before[0])) return 1;
  for (let size = tokens.length; size > 1; size--) if (SMALL[textOf(tokens.slice(0, size))]) return size;
  return 1;
}

// Flera substantiv i rad kan vara ett enda ord i ordlistan, som 第 + 一. Ger null om de inte kan höra ihop.
function compoundText(groups, start, size) {
  const part = groups.slice(start, start + size);
  const isPart = ([t, ...more]) => !more.length && isJapanese(t.surface_form)
    && (t.pos === "名詞" && t.pos_detail_1 !== "非自立" || t.pos === "接頭詞");
  return part.length === size && part.every(isPart) ? textOf(part.flat()) : null;
}

// Alla skrivsätt som kan behövas, så att ordlistan bara behöver läsas igenom en gång
export function wantedForms(groupLists) {
  const forms = new Set();
  for (const groups of groupLists) groups.forEach((group, i) => {
    for (const form of dictionaryForms(group[0])) forms.add(form);
    for (const size of [2, 3, 4]) forms.add(compoundText(groups, i, size));
  });
  forms.delete(null);
  return forms;
}

// ---- Förklara orden ----
export function explain(groups, found) {
  const words = [];
  for (let i = 0; i < groups.length;) {
    const group = groups[i], size = [4, 3, 2].find(n => found.has(compoundText(groups, i, n)));
    if (!isJapanese(group[0].surface_form) || group[0].pos === "記号") { words.push({ ruby: [[textOf(group), ""]] }); i++; }
    else if (size) { words.push(explainCompound(groups.slice(i, i + size).flat(), found)); i += size; }
    else { words.push(explainGroup(group, words.at(-1), found)); i++; }
  }
  return words;
}

// は låter wa som partikel, också inne i uttryck som 実は och こんにちは
const endsInWa = t => t.surface_form.endsWith("は") && t.pronunciation?.endsWith("ワ");
const spoken = t => endsInWa(t) ? t.reading.slice(0, -1) + "ワ" : t.reading ?? t.surface_form;

function emptyWord(tokens, kind) {
  const text = textOf(tokens);
  return {
    text, kind, base: "", baseReading: "", meanings: [], endings: [],
    ruby: tokens.flatMap(t => ruby(t.surface_form, t.reading)),
    reading: hiragana(tokens.map(spoken).join("")),
    hasWa: tokens.some(endsInWa),
    kanji: [...new Set(text)].filter(c => hasKanji(c) && c !== "々"),
  };
}
const swedish = text => ({ text, tags: [], sv: true });
const isPronoun = (t, entry) => t.pos_detail_1 === "代名詞" || entry.senses[0].kinds[0] === "pn";

function addEntry(word, entry) {
  word.meanings = entry.senses.map(({ text, tags }) => ({ text, tags: tags.filter(tag => tag !== "uk") }));
  if (entry.senses[0].kinds.includes("exp")) word.kind = "uttryck";
}

function explainCompound(tokens, found) {
  const word = emptyWord(tokens, KINDS["名詞"]);
  const entry = lookUp({ surface_form: word.text, reading: tokens.map(t => t.reading ?? "").join(""), pos: "名詞" }, found);
  addEntry(word, entry);
  word.kind = KINDS["名詞"];
  return word;
}

function explainGroup(group, before, found) {
  const first = group[0];
  const particle = first.pos === "助詞" && explainParticle(group, before);
  if (particle) return particle;

  const word = emptyWord(group, first.pos_detail_1 === "形容動詞語幹" ? "adjektiv" : KINDS[first.pos] ?? "ord");
  if (isVerbal(first)) {
    if (word.text !== first.basic_form) word.base = first.basic_form;
    word.endings = explainEndings(group);
  }
  const small = findSmallWord(first, word.text, before), entry = small ? null : lookUp(first, found);
  if (small) {
    word.kind = small[0];
    word.meanings = [swedish(small[1])];
  } else if (entry) {
    addEntry(word, entry);
    if (hasKanji(word.base)) word.baseReading = hiragana(entry.reading);
    if (!first.reading && group.length === 1) word.reading = hiragana(entry.reading);
    if (isPronoun(first, entry)) word.kind = "pronomen";
  } else if (first.pos_detail_2 === "人名") word.meanings = [swedish("Ett namn på en person.")];
  else if (first.pos_detail_2 === "地域") word.meanings = [swedish("Ett ortnamn.")];
  return word;
}

const PARTICLE_SOUNDS = { "は": "わ", "へ": "え", "を": "お" };   // skrivs på ett sätt men uttalas på ett annat
function explainParticle(group, before) {
  const text = textOf(group), afterAdjective = text === "に" && before?.kind === "adjektiv";
  const meaning = afterAdjective ? PARTICLES["に|副詞化"] : PARTICLES[`${text}|${group[0].pos_detail_1}`] ?? PARTICLES[text];
  if (!meaning) return null;
  const word = emptyWord(group, KINDS["助詞"]);
  return { ...word, reading: PARTICLE_SOUNDS[text] ?? word.reading, meanings: [swedish(meaning)] };
}

function findSmallWord(first, text, before) {
  if (text === "ねえ" && before?.kind !== "substantiv") return null;   // annars är det utropet ”du!”
  return SMALL[`${text}|${first.pos_detail_1}`] ?? SMALL[isVerbal(first) ? first.basic_form : text];
}

// Ger [ändelse, förklaring, grundform] för varje ändelse
function explainEndings(group) {
  const [first, ...rest] = group, out = [];
  if (first.slang) out.push([textOf(group), SLANG_NOTE, ""]);
  if (isCommand(first)) out.push([first.surface_form, IMPERATIVE, ""]);
  rest.forEach((t, i) => {
    let text = endingText(t, group[i], i === rest.length - 1);
    if (!text) return;
    if (isCommand(t) && !["くれる", "なさる", "くださる"].includes(t.basic_form)) text += " " + IMPERATIVE;
    const showBase = t.pos !== "助詞" && !isPast(t) && t.basic_form !== t.surface_form;
    out.push([t.surface_form, text, showBase ? t.basic_form : ""]);
  });
  return out;
}
function endingText(t, before, isLast) {
  const text = t.surface_form;
  if (["よい", "いい"].includes(t.basic_form) && before.surface_form === "ば") return FORMS["ばいい"];
  if (t.pos === "助詞" && ["て", "で"].includes(text)) {
    if (before.basic_form === "ない") return FORMS["ないで"];
    return isLast ? FORMS["て sist"] : FORMS["て"];
  }
  if (isPast(t)) return FORMS[text] ?? ENDINGS["た"];
  return FORMS[text] ?? (t.pos === "助詞" ? null : ENDINGS[t.basic_form]) ?? ENDINGS[text];
}
