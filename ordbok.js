// Ordlistan: läser dess rader och väljer den post som passar bäst för ett ord.
import { hasKanji, hiragana } from "./kana.js";

// En rad är skrivsätt, läsningar, "1" om ordet är vanligt, och betydelser, med tabb emellan.
// Raderna är många, så bara de vi behöver delas upp helt. found fylls på: skrivsätt -> poster.
export function readLine(line, wanted, found) {
  const firstTab = line.indexOf("\t"), secondTab = line.indexOf("\t", firstTab + 1);
  const kanji = line.slice(0, firstTab).split(";").filter(Boolean), kana = line.slice(firstTab + 1, secondTab).split(";");
  const forms = new Set([...kanji, ...kana].filter(form => wanted.has(form)));
  if (!forms.size) return;
  const [common, senses] = line.slice(secondTab + 1).split("\t");
  const entry = {
    kanji, kana, common: common === "1",
    senses: JSON.parse(senses).map(([kinds, tags, text]) => ({ kinds: kinds.split(" "), tags, text })),
  };
  for (const form of forms) {
    if (!found.has(form)) found.set(form, []);
    found.get(form).push(entry);
  }
}

// Kuromojis ordklasser och de som passar i ordlistan. Den viktigaste står först.
const KINDS = {
  "動詞": ["v", "vs"], "形容詞": ["a"], "副詞": ["adv", "n", "na"], "名詞": ["n", "vs", "na", "pn", "num", "suf", "ctr", "adv"],
  "連体詞": ["adn"], "接続詞": ["conj"], "感動詞": ["int", "exp"], "接頭詞": ["pre"], "助詞": ["prt"], "助動詞": ["aux", "v"],
};
const hasKind = (sense, kinds) => sense.kinds.some(kind => kinds.includes(kind));

// Skrivsätten ett ord kan stå under i ordlistan: grundformen, den i hiragana och ordet som det är skrivet
export function dictionaryForms(token) {
  const base = token.basic_form && token.basic_form !== "*" ? token.basic_form : token.surface_form;
  return [...new Set([base, hiragana(base), token.surface_form])];
}

// Många ord delar skrivsätt. Poängen är avvägda så att rätt ordklass väger tyngst, sedan hur vanligt ordet är.
const POINTS = { rightKind: 8, common: 3, writtenInKana: 2, mainSpelling: 1, sameSound: 2, old: -5, laterForm: -2 };

export function lookUp(token, found) {
  const kinds = KINDS[token.pos] ?? [], sound = hiragana(token.reading ?? "");
  let best = null, bestScore = -1;
  dictionaryForms(token).forEach((form, order) => {
    for (const entry of found.get(form) ?? []) {
      const reading = entry.kana.find(kana => hiragana(kana)[0] === sound[0]) ?? entry.kana[0];
      const score = scoreEntry(entry, form, kinds, hiragana(reading), sound) + order * POINTS.laterForm;
      if (score > bestScore) { bestScore = score; best = { ...entry, reading }; }
    }
  });
  if (!best) return null;
  // Betydelser med rätt ordklass först. Substantiv har många närliggande klasser, och där duger alla.
  const main = token.pos === "名詞" ? kinds : kinds.slice(0, 1);
  const fitting = best.senses.filter(sense => hasKind(sense, main));
  return { ...best, senses: [...fitting, ...best.senses.filter(sense => !fitting.includes(sense))] };
}

function scoreEntry(entry, form, kinds, reading, sound) {
  const usuallyKana = !entry.kanji.length || entry.senses[0].tags.includes("uk");
  let score = 0;
  if (entry.senses.some(sense => hasKind(sense, kinds))) score += POINTS.rightKind;
  if (entry.common) score += POINTS.common;
  if (!hasKanji(form) && usuallyKana) score += POINTS.writtenInKana;
  if (hasKanji(form) && entry.kanji[0] === form) score += POINTS.mainSpelling;
  if (entry.senses.every(sense => sense.tags.includes("gammalt") || sense.tags.includes("ovanligt"))) score += POINTS.old;
  // De två första ljuden räcker, för slutet böjs
  if (reading && reading[0] === sound[0]) score += POINTS.sameSound * (reading.length > 1 && reading[1] === sound[1] ? 2 : 1);
  return score;
}
