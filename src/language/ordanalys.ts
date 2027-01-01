// Delar upp en replik i ord och förklarar varje ord. Kuromoji delar upp texten i små bitar (tokens);
// här sätts böjningar ihop med sitt verb till grupper, och varje grupp blir ett förklarat ord.
import { ABLE, describing, ENDINGS, FORMS, IMPERATIVE, KINDS, PARTICLES, SLANG_NOTE, SMALL } from "./grammatik.ts";
import { hasKanji, hiragana, isJapanese, ruby } from "./kana.ts";
import { dictionaryForms, isOld, lookUp, type Dictionary, type Entry } from "./ordbok.ts";
import { isWord } from "./arord.ts";
import { lookalikes } from "./liknande.ts";
import type { Ending, Part, Word } from "../types/types.ts";
import type { Token, Tokenizer } from "../vendor/kuromoji/kuromoji.js";

interface AppToken extends Token { slang?: boolean }   // talspråk som appen har klippt ut

const textOf = (tokens: Token[]) => tokens.map(t => t.surface_form).join("");
const isVerbal = (t: Token) => t.pos === "動詞" || t.pos === "形容詞";
const isPast = (t: Token) => t.pos === "助動詞" && t.conjugated_type === "特殊・タ";   // た, och だ i 飲んだ
const isCommand = (t: Token) => t.conjugated_form.startsWith("命令");

// ---- Dela upp i bitar ----
// Talspråk som Kuromoji delar fel klipps ut innan resten delas upp
const SLANG: Record<string, string> = {
  "うるせえ": "うるさい", "うるせぇ": "うるさい", "すげえ": "すごい", "すげぇ": "すごい", "やべえ": "やばい", "やべぇ": "やばい",
  "ひでえ": "ひどい", "ひでぇ": "ひどい", "つええ": "つよい",
};
const EXCLAMATIONS = ["ったく", "もォ", "もぉ"];
const YATSU = "(?<![おはア-ヶ])やつ(?=ない|ねえ|だ|が|は|を|も|に|の|ら|$|[…！？!?])";   // やつ som eget ord, inte i おやつ
const CUT_OUT = new RegExp(`(${[...Object.keys(SLANG), ...EXCLAMATIONS, YATSU].join("|")}|[a-z]+)`, "i");   // latinska bokstäver är ofta fel lästa och får inte påverka orden bredvid

const makeToken = (text: string, base: string, pos: string, kind: string): AppToken =>
  ({ surface_form: text, basic_form: base, reading: text, pos, pos_detail_1: kind, conjugated_form: "*" });

export function splitText(text: string, tokenizer: Tokenizer): AppToken[] {
  // split med en grupp i mönstret tar med det utklippta: på udda platser
  return text.normalize("NFC").split(CUT_OUT).flatMap((part, i) => {
    if (!part) return [];
    if (SLANG[part]) return [{ ...makeToken(part, SLANG[part], "形容詞", "自立"), slang: true }];
    if (!isJapanese(part)) return [makeToken(part, part, "記号", "一般")];
    if (i % 2) return [makeToken(part, part, part === "やつ" ? "名詞" : "感動詞", "一般")];
    return tokenizer.tokenize(part).flatMap(splitSugiyo).flatMap(splitDays).map(useNihon);
  });
}
// 甘すぎよ är すぎ + よ, inte en uppmaning
function splitSugiyo(t: Token): Token[] {
  if (t.surface_form !== "すぎよ") return [t];
  return [
    { ...t, surface_form: "すぎ", reading: "スギ", conjugated_form: "連用形" },
    { ...makeToken("よ", "よ", "助詞", "終助詞"), reading: "ヨ" },
  ];
}

// 五日間 delas i 五 + 日間. Som 五 + 日 + 間 går 五日 att slå upp, med rätt läsning.
function splitDays(t: Token): Token[] {
  if (t.surface_form !== "日間") return [t];
  return [{ ...t, surface_form: "日", basic_form: "日", reading: "ニチ" }, { ...t, surface_form: "間", basic_form: "間", reading: "カン" }];
}

// Kuromoji läser 日本 som にっぽん, men にほん är det vanliga
const useNihon = (t: Token) => t.surface_form.includes("日本") ? { ...t, reading: t.reading?.replace("ニッポン", "ニホン") } : t;

// ---- Sätt ihop till ord ----
const CONNECTING = ["て", "で", "ば", "ても", "でも", "ちゃ", "じゃ", "ながら", "たり", "だり"];

// Är biten t en fortsättning på verbet eller adjektivet som gruppen börjar med?
function continues(group: Token[], t: Token) {
  if (!isVerbal(group[0])) return false;
  if (t.pos === "助動詞") return isPast(t) || !["だ", "です", "らしい"].includes(t.basic_form) || group.at(-1)!.basic_form === "ます";
  if (t.pos === "助詞") return t.pos_detail_1 === "接続助詞" && CONNECTING.includes(t.surface_form);
  if (t.pos === "名詞") return t.pos_detail_1 === "接尾" && ["さ", "そう"].includes(t.surface_form);
  return t.pos === "動詞" && t.pos_detail_1 === "接尾" || isVerbal(t) && t.pos_detail_1 === "非自立";
}

export function groupTokens(tokens: AppToken[]) {
  const groups: AppToken[][] = [];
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
function smallWordSize(tokens: Token[], before?: Token[]) {
  if (tokens[0].surface_form === "じゃ" && before && isVerbal(before[0])) return 1;
  for (let size = tokens.length; size > 1; size--) if (SMALL[textOf(tokens.slice(0, size))]) return size;
  return 1;
}

// Flera substantiv i rad kan vara ett enda ord i ordlistan, som 第 + 一. Ger null om de inte kan höra ihop.
function compoundText(groups: Token[][], start: number, size: number) {
  const part = groups.slice(start, start + size);
  const isPart = ([t, ...more]: Token[]) => !more.length && isJapanese(t.surface_form)
    && (t.pos === "名詞" && t.pos_detail_1 !== "非自立" || t.pos === "接頭詞");
  return part.length === size && part.every(isPart) ? textOf(part.flat()) : null;
}

// Alla skrivsätt som kan behövas, så att ordlistan bara behöver läsas igenom en gång
export function wantedForms(groupLists: Token[][][]) {
  const forms = new Set<string>();
  for (const groups of groupLists) groups.forEach((group, i) => {
    for (const form of dictionaryForms(group[0])) forms.add(form);
    forms.add(verbBehind(group[0]));
    if (isUnknown(group[0])) for (const form of lookalikes(group[0].surface_form)) forms.add(form);
    for (const size of [2, 3, 4]) forms.add(compoundText(groups, i, size) ?? "");
  });
  forms.delete("");
  return forms;
}

// ---- Förklara orden ----
export function explain(groups: AppToken[][], found: Dictionary) {
  const words: Part[] = [];
  for (let i = 0; i < groups.length;) {
    const group = groups[i], size = [4, 3, 2].find(n => found.has(compoundText(groups, i, n) ?? ""));
    if (!isJapanese(group[0].surface_form) || group[0].pos === "記号") { words.push({ ruby: [[textOf(group), ""]] }); i++; }
    else if (size) { words.push(explainCompound(groups.slice(i, i + size).flat(), found)); i += size; }
    else { words.push(explainGroup(group, words.at(-1), found)); i++; }
    const [before, word] = words.slice(-2);
    if (word && isWord(before) && isWord(word) && describes(groups[groups.indexOf(group) - 1], group[0])) before.endings.push([before.text, describing(word.text), ""]);
  }
  return words;
}

// Ett verb direkt före ett substantiv beskriver det: 歩くひと är en människa som går.
// Före pronomen och tidsord börjar det oftare en ny mening, för i manga saknas skiljetecken.
function describes(verb: Token[], { pos, pos_detail_1 }: Token) {
  const isPlain = verb[0].pos === "動詞" && verb.at(-1)!.conjugated_form === "基本形" && verb.at(-1)!.basic_form !== "ます";
  return isPlain && pos === "名詞" && ["一般", "固有名詞", "サ変接続"].includes(pos_detail_1);
}

// は låter wa som partikel, också inne i uttryck som 実は och こんにちは
const endsInWa = (t: Token) => t.surface_form.endsWith("は") && t.pronunciation?.endsWith("ワ");
const spoken = (t: Token) => endsInWa(t) && t.reading ? t.reading.slice(0, -1) + "ワ" : t.reading ?? t.surface_form;

function emptyWord(tokens: Token[], kind: string): Word {
  const text = textOf(tokens);
  return {
    text, kind, base: "", baseReading: "", meanings: [], endings: [],
    ruby: tokens.flatMap(t => ruby(t.surface_form, t.reading)),
    reading: hiragana(tokens.map(spoken).join("")),
    hasWa: tokens.some(endsInWa),
    kanji: [...new Set(text)].filter(c => hasKanji(c) && c !== "々"),
  };
}
const kindOf = (part?: Part) => part && isWord(part) ? part.kind : "";
const swedish = (text: string) => ({ text, tags: [], sv: true });
const isPronoun = (t: Token, entry: Entry) => t.pos_detail_1 === "代名詞" || entry.senses[0].kinds[0] === "pn";

function addEntry(word: Word, entry: Entry) {
  word.meanings = entry.senses.map(({ text, tags }) => ({ text, tags: tags.filter(tag => tag !== "uk") }));
  if (entry.senses[0].kinds.includes("exp")) word.kind = "uttryck";
}

function explainCompound(tokens: Token[], found: Dictionary) {
  const word = emptyWord(tokens, KINDS["名詞"]);
  // Kuromoji läser siffran för sig, så 一人 blir いちにん. Ordlistan vet att det heter ひとり.
  const isCount = tokens[0].pos_detail_1 === "数", reading = tokens.map(t => t.reading ?? "").join("");
  // 五分 är oftast fem minuter, men ordlistans vanligaste 五分 är ”hälften”
  const minutes = isCount && found.get(word.text)?.find(e => /\bminutes?\b/.test(e.senses[0].text));
  const entry = minutes || lookUp({ surface_form: word.text, basic_form: "*", reading, pos: "名詞" }, found);
  if (entry) addEntry(word, entry);
  if (entry && isCount) {
    word.reading = hiragana(entry.kana[0]);
    word.ruby = ruby(word.text, entry.kana[0]);
  }
  word.kind = KINDS["名詞"];
  return word;
}

// 読める (kan läsa) och 出せ (ta fram!) saknas i ordlistan, men kommer av 読む och 出す
const E_TO_U: Record<string, string> = { "え": "う", "け": "く", "げ": "ぐ", "せ": "す", "て": "つ", "ね": "ぬ", "べ": "ぶ", "め": "む", "れ": "る" };
function verbBehind({ pos, basic_form }: Token) {
  const ending = E_TO_U[basic_form?.at(-2) ?? ""];
  return pos === "動詞" && ending && basic_form.endsWith("る") ? basic_form.slice(0, -2) + ending : "";
}
function explainAble(word: Word, group: AppToken[], found: Dictionary) {
  const [first] = group, base = verbBehind(first), entry = base && lookUp({ ...first, basic_form: base }, found);
  if (!entry) return null;
  const isDemand = group.length === 1 && !first.surface_form.endsWith("る");
  word.base = base;
  word.endings = [[first.surface_form, isDemand ? IMPERATIVE : ABLE, ""], ...word.endings];
  return entry;
}

function explainGroup(group: AppToken[], before: Part | undefined, found: Dictionary) {
  const first = group[0];
  const particle = first.pos === "助詞" && explainParticle(group, before);
  if (particle) return particle;

  const word = emptyWord(group, first.pos_detail_1 === "形容動詞語幹" ? "adjektiv" : KINDS[first.pos] ?? "ord");
  if (isVerbal(first)) {
    if (word.text !== first.basic_form) word.base = first.basic_form;
    word.endings = explainEndings(group);
  }
  const small = findSmallWord(first, word.text, before), listed = small ? null : lookUp(first, found);
  const entry = small || listed && !isOld(listed) ? listed : explainAble(word, group, found) ?? listed;
  if (small) {
    word.kind = small[0];
    word.meanings = [swedish(small[1])];
  } else if (entry) {
    addEntry(word, entry);
    if (hasKanji(word.base)) word.baseReading = hiragana(entry.reading);
    if (!first.reading && group.length === 1) word.reading = hiragana(entry.reading);
    if (isPronoun(first, entry)) word.kind = "pronomen";
  } else if (first.pos_detail_2 === "人名") word.meanings = [swedish("Ett namn på en person.")];
  else if (first.pos_detail_1 === "固有名詞") word.meanings = [swedish("Ett namn, på en plats eller person. Namn kan läsas på flera sätt.")];
  if (!small && !entry && isUnknown(first)) word.maybe = likelyWord(word.text, found);
  return word;
}
const isUnknown = (t: Token) => !t.reading;   // finns inte heller i Kuromoji, som kan många namn
function likelyWord(text: string, found: Dictionary) {
  for (const form of lookalikes(text)) {
    const entry = found.get(form)?.find(e => e.common);
    if (entry) return { text: form, meaning: entry.senses[0].text };
  }
}

const PARTICLE_SOUNDS: Record<string, string> = { "は": "わ", "へ": "え", "を": "お" };   // skrivs på ett sätt men uttalas på ett annat
function explainParticle(group: Token[], before?: Part): Word | null {
  const text = textOf(group), afterAdjective = text === "に" && kindOf(before) === "adjektiv";
  const meaning = afterAdjective ? PARTICLES["に|副詞化"] : PARTICLES[`${text}|${group[0].pos_detail_1}`] ?? PARTICLES[text];
  if (!meaning) return null;
  const word = emptyWord(group, KINDS["助詞"]);
  return { ...word, reading: PARTICLE_SOUNDS[text] ?? word.reading, meanings: [swedish(meaning)] };
}

function findSmallWord(first: Token, text: string, before?: Part) {
  if (text === "ねえ" && kindOf(before) !== "substantiv") return null;   // annars är det utropet ”du!”
  return SMALL[`${text}|${first.pos_detail_1}`] ?? SMALL[isVerbal(first) ? first.basic_form : text];
}

// Ger [ändelse, förklaring, grundform] för varje ändelse
function explainEndings(group: AppToken[]) {
  const [first, ...rest] = group, out: Ending[] = [];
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
function endingText(t: Token, before: Token, isLast: boolean) {
  const text = t.surface_form;
  if (["よい", "いい"].includes(t.basic_form) && before.surface_form === "ば") return FORMS["ばいい"];
  if (t.pos === "助詞" && ["て", "で"].includes(text)) {
    if (before.basic_form === "ない") return FORMS["ないで"];
    return isLast ? FORMS["て sist"] : FORMS["て"];
  }
  if (isPast(t)) return FORMS[text] ?? ENDINGS["た"];
  return FORMS[text] ?? (t.pos === "助詞" ? null : ENDINGS[t.basic_form]) ?? ENDINGS[text];
}
