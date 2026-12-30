// Delar upp en replik i ord och förklarar varje ord. Uppdelningen i små bitar görs av Kuromoji;
// här sätts böjningar ihop med sitt verb, och betydelserna slås upp i ordlistan.
import { ENDINGS, FORMS, IMPERATIVE, KINDS, PARTICLES, SLANG_NOTE, SMALL } from "./grammatik.js";

export const hiragana = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const KANJI = /[\u3400-\u9fff々]/;
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff々]/;

// Talspråk som Kuromoji delar fel. De klipps ut innan resten delas upp.
const SLANG = { "うるせえ": "うるさい", "うるせぇ": "うるさい", "すげえ": "すごい", "すげぇ": "すごい", "やべえ": "やばい", "やべぇ": "やばい", "ひでえ": "ひどい", "ひでぇ": "ひどい", "つええ": "つよい" };
const FIXED = /(うるせえ|うるせぇ|すげえ|すげぇ|やべえ|やべぇ|ひでえ|ひでぇ|つええ|ったく|もォ|もぉ|(?<![おはア-ヶ])やつ(?=ない|ねえ|だ|が|は|を|も|に|の|ら|$|[…！？!?]))/;

export function tokens(text, tokenizer) {
  return text.normalize("NFC").split(FIXED).filter(Boolean).flatMap(part => {
    if (SLANG[part]) return [{ surface_form: part, basic_form: SLANG[part], reading: part, pos: "形容詞", pos_detail_1: "自立", conjugated_form: "*", slang: true }];
    if (FIXED.test(part) && part.match(FIXED)[0] === part) return [{ surface_form: part, basic_form: part, reading: part, pos: part === "やつ" ? "名詞" : "感動詞", pos_detail_1: "一般", conjugated_form: "*" }];
    return tokenizer.tokenize(part).flatMap(fixToken);
  });
}

// 甘すぎよ är すぎ + よ, inte en uppmaning
const fixToken = t => t.surface_form === "すぎよ"
  ? [{ ...t, surface_form: "すぎ", reading: "スギ", conjugated_form: "連用形" }, { surface_form: "よ", basic_form: "よ", reading: "ヨ", pos: "助詞", pos_detail_1: "終助詞", conjugated_form: "*" }]
  : [t];
const isPast = t => t.pos === "助動詞" && t.conjugated_type === "特殊・タ";   // た, och だ i 飲んだ
const isVerbal = t => t.pos === "動詞" || t.pos === "形容詞";
const CONNECTING = new Set(["て", "で", "ば", "ても", "でも", "ちゃ", "じゃ", "ながら", "たり", "だり"]);
// Hör biten t ihop med verbet eller adjektivet som gruppen g börjar med?
function continues(g, t) {
  const first = g[0], last = g.at(-1);
  if (!isVerbal(first)) return false;
  if (t.pos === "助動詞") return isPast(t) || !["だ", "です", "らしい"].includes(t.basic_form) || last.basic_form === "ます";
  if (t.pos === "助詞") return t.pos_detail_1 === "接続助詞" && CONNECTING.has(t.surface_form);
  if (t.pos === "動詞" && t.pos_detail_1 === "接尾") return true;
  if (isVerbal(t) && t.pos_detail_1 === "非自立") return true;
  return t.pos === "名詞" && t.pos_detail_1 === "接尾" && ["さ", "そう"].includes(t.surface_form);
}

export function group(list) {
  const groups = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i], g = groups.at(-1);
    if (g && continues(g, t)) { g.push(t); continue; }
    // だった, じゃない, んだ: småord som hör ihop
    const rest = list.slice(i, i + 4).map(x => x.surface_form);
    const verbBefore = g && isVerbal(g[0]);
    let size = 1;
    for (const n of [2, 3, 4]) if (rest.length >= n && SMALL[rest.slice(0, n).join("")] && !(verbBefore && rest[0] === "じゃ")) size = n;
    groups.push(list.slice(i, i + size));
    i += size - 1;
  }
  return groups;
}

// Alla skrivsätt som kan behövas, så att ordlistan bara behöver läsas igenom en gång
export function wantedForms(groupLists) {
  const forms = new Set();
  for (const groups of groupLists) groups.forEach((g, i) => {
    for (const f of keys(g[0])) forms.add(f);
    for (const n of [2, 3, 4]) { const c = compound(groups, i, n); if (c) forms.add(c); }
  });
  return forms;
}
const keys = t => { const base = !t.basic_form || t.basic_form === "*" ? t.surface_form : t.basic_form; return [...new Set([base, hiragana(base), t.surface_form])]; };
// Flera substantiv i rad kan vara ett enda ord i ordlistan
function compound(groups, i, n) {
  const part = groups.slice(i, i + n);
  return part.length === n && part.every(g => g.length === 1 && (g[0].pos === "名詞" && g[0].pos_detail_1 !== "非自立" || g[0].pos === "接頭詞") && JAPANESE.test(g[0].surface_form))
    ? part.map(g => g[0].surface_form).join("") : null;
}

// En rad i ordlistan: skrivsätt, läsningar, vanligt ord, betydelser
export function readLine(line, wanted, found) {
  const a = line.indexOf("\t"), b = line.indexOf("\t", a + 1);
  const spellings = line.slice(0, a), readings = line.slice(a + 1, b);
  let entry = null;
  for (const form of (spellings ? spellings + ";" + readings : readings).split(";")) {
    if (!wanted.has(form)) continue;
    if (!entry) {
      const c = line.indexOf("\t", b + 1);
      entry = { kanji: spellings ? spellings.split(";") : [], kana: readings.split(";"), common: c > b + 1, senses: JSON.parse(line.slice(c + 1)) };
    }
    if (!found.has(form)) found.set(form, []);
    if (!found.get(form).includes(entry)) found.get(form).push(entry);
  }
}

const MATCHES = { "動詞": ["v", "vs"], "形容詞": ["a"], "副詞": ["adv", "n", "na"], "名詞": ["n", "vs", "na", "pn", "num", "suf", "ctr", "adv"], "連体詞": ["adn"], "接続詞": ["conj"], "感動詞": ["int", "exp"], "接頭詞": ["pre"], "助詞": ["prt"], "助動詞": ["aux", "v"] };
const kindsOf = s => s[0].split(" ");
function samePrefix(a, b) { let n = 0; while (n < a.length && a[n] === b[n]) n++; return n; }

// Bästa posten för ordet: rätt skrivsätt, ordklass och läsning
function lookUp(t, found) {
  const reading = hiragana(t.reading ?? ""), fits = MATCHES[t.pos] ?? [];
  let best = null, top = -1;
  keys(t).forEach((form, order) => {
    for (const e of found.get(form) ?? []) {
      const kana = e.kana.find(k => hiragana(k)[0] === reading[0]) ?? e.kana[0], usuallyKana = e.senses[0][1].includes("uk");
      const fit = e.senses.some(s => kindsOf(s).some(k => fits.includes(k)));
      const old = e.senses.every(s => s[1].includes("gammalt") || s[1].includes("ovanligt"));
      const written = KANJI.test(form) ? (e.kanji[0] === form ? 1 : 0) : !e.kanji.length || usuallyKana ? 2 : 0;
      const score = (fit ? 8 : 0) + (e.common ? 3 : 0) + written + Math.min(2, samePrefix(hiragana(kana), reading)) * 2 - (old ? 5 : 0) - order * 2;
      if (score > top) { top = score; best = { ...e, reading: kana }; }
    }
  });
  if (!best) return null;
  const main = fits.length > 2 && t.pos === "名詞" ? fits : fits.slice(0, 1);
  const right = best.senses.filter(s => kindsOf(s).some(k => main.includes(k)));
  return { ...best, senses: [...right, ...best.senses.filter(s => !right.includes(s))] };
}

// Läsningen ovanför kanji, utan den del som redan står i kana: 盗ん → 盗(ぬす)ん
export function ruby(surface, reading) {
  const r = hiragana(reading ?? "");
  if (!KANJI.test(surface) || !r) return [[surface, ""]];
  let a = 0, b = 0;
  while (a < surface.length && !KANJI.test(surface[a]) && hiragana(surface[a]) === r[a]) a++;
  while (b < surface.length - a - 1 && !KANJI.test(surface.at(-1 - b)) && hiragana(surface.at(-1 - b)) === r.at(-1 - b)) b++;
  return [[surface.slice(0, a), ""], [surface.slice(a, surface.length - b), r.slice(a, r.length - b)], [surface.slice(surface.length - b), ""]].filter(p => p[0]);
}

function explainEnding(t, before, isLast) {
  const s = t.surface_form, base = isPast(t) ? "た" : t.basic_form;
  let text = FORMS[s] ?? (t.pos === "助詞" ? ENDINGS[s] : ENDINGS[base] ?? ENDINGS[s]);
  if (t.pos === "助詞" && (s === "て" || s === "で")) text = before.basic_form === "ない" ? FORMS["ないで"] : isLast ? FORMS["て sist"] : FORMS["て"];
  if ((base === "よい" || base === "いい") && before.surface_form === "ば") text = FORMS["ばいい"];
  if (!text) return null;
  if (t.conjugated_form?.startsWith("命令") && !["くれる", "なさる", "くださる"].includes(base)) text += " " + IMPERATIVE;
  return [s, text, t.pos !== "助詞" && base !== s && !isPast(t) ? base : ""];
}

export function explain(groups, found) {
  const words = [];
  for (let i = 0; i < groups.length; i++) {
    let g = groups[i], entry = null;
    if (!JAPANESE.test(g[0].surface_form) || g[0].pos === "記号") { words.push({ ruby: g.map(t => [t.surface_form, ""]) }); continue; }
    for (const n of [4, 3, 2]) {
      const c = compound(groups, i, n);
      if (c && found.has(c)) {
        const parts = groups.slice(i, i + n).flat();
        entry = lookUp({ surface_form: c, basic_form: c, reading: parts.map(t => t.reading ?? "").join(""), pos: "名詞" }, found);
        g = parts; i += n - 1;
        break;
      }
    }
    words.push(entry ? { ...describe(g, entry), kind: KINDS["名詞"], endings: [] } : describe(g, null, words.at(-1), found));
  }
  return words;
}

function describe(g, entry, before, found) {
  const t = g[0], text = g.map(x => x.surface_form).join("");
  const word = { text, ruby: g.flatMap(x => ruby(x.surface_form, x.reading)), reading: hiragana(g.map(x => x.reading ?? x.surface_form).join("")), kind: t.pos_detail_1 === "形容動詞語幹" ? "adjektiv" : KINDS[t.pos] ?? "ord", base: "", baseReading: "", meanings: [], endings: [], kanji: [...new Set(text)].filter(c => KANJI.test(c) && c !== "々") };
  if (text === "は" && t.pos === "助詞") word.reading = "わ";
  if (text === "へ" && t.pos === "助詞") word.reading = "え";
  if (text === "を" && t.pos === "助詞") word.reading = "お";
  if (!entry) {
    const particle = t.pos === "助詞" && (PARTICLES[`${text}|${t.pos_detail_1}`] ?? PARTICLES[text]);
    if (particle && text === "に" && before?.kind === "adjektiv") return { ...word, meanings: [{ text: PARTICLES["に|副詞化"], tags: [], sv: true }] };
    if (particle) return { ...word, meanings: [{ text: particle, tags: [], sv: true }] };
    const base = isVerbal(t) ? t.basic_form : text;
    const afterNoun = before?.kind === "substantiv";
    const small = SMALL[`${text}|${t.pos_detail_1}`] ?? SMALL[base];
    if (small && !(text === "ねえ" && !afterNoun)) { word.kind = small[0]; word.meanings = [{ text: small[1], tags: [], sv: true }]; }
    else entry = lookUp(t, found);
    if (isVerbal(t)) {
      if (text !== t.basic_form) word.base = t.basic_form;
      if (t.slang) word.endings.push([text, SLANG_NOTE, ""]);
      if (t.conjugated_form.startsWith("命令")) word.endings.push([t.surface_form, IMPERATIVE, ""]);
      for (const [i, x] of g.entries()) { const e = i && explainEnding(x, g[i - 1], i === g.length - 1); if (e) word.endings.push(e); }
    }
  }
  if (entry) {
    word.meanings = entry.senses.map(s => ({ text: s[2], tags: s[1].filter(x => x !== "uk") }));
    if (word.base && KANJI.test(word.base)) word.baseReading = hiragana(entry.reading);
    if (!t.reading && g.length === 1) word.reading = hiragana(entry.reading);
    if (kindsOf(entry.senses[0]).includes("exp")) word.kind = "uttryck";
    if (t.pos_detail_1 === "代名詞" || kindsOf(entry.senses[0])[0] === "pn") word.kind = "pronomen";
  }
  if (t.pos_detail_2 === "人名" || t.pos_detail_2 === "地域") { if (!word.meanings.length) word.meanings = [{ text: t.pos_detail_2 === "人名" ? "Ett namn på en person." : "Ett ortnamn.", tags: [], sv: true }]; }
  return word;
}
