// Skrivtecken: vilken sort de är, hur kana låter i latinska bokstäver och läsningen ovanför kanji
import type { Ruby } from "../types/types.ts";

export const hiragana = (text: string) => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
export const hasKanji = (text: string) => /[\u3400-\u9fff々]/.test(text);
export const isJapanese = (text: string) => /[\u3040-\u30ff\u3400-\u9fff々]/.test(text);
// Flera latinska bokstäver och knappt några japanska tecken, som när läsmodellen får engelsk text
export function isMostlyLatin(text: string) {
  const count = (letters: RegExp) => text.match(letters)?.length ?? 0;
  const latin = count(/[a-zａ-ｚ]/gi);
  return latin >= 3 && latin > 2 * count(/[\u3040-\u30ff\u3400-\u9fff々]/g);
}

export type Script = "kanji" | "hiragana" | "katakana";
export function script(c: string): Script | "" {
  if (hasKanji(c)) return "kanji";
  if (/[\u3041-\u309f]/.test(c)) return "hiragana";
  if (/[\u30a1-\u30ff]/.test(c)) return "katakana";
  return "";
}

const ROWS = {
  "": "あいうえお", k: "かきくけこ", s: "さしすせそ", t: "たちつてと", n: "なにぬねの", h: "はひふへほ", m: "まみむめも",
  r: "らりるれろ", g: "がぎぐげご", z: "ざじずぜぞ", d: "だぢづでど", b: "ばびぶべぼ", p: "ぱぴぷぺぽ",
};
const SOUNDS: Record<string, string> = {
  や: "ya", ゆ: "yu", よ: "yo", わ: "wa", ゐ: "i", ゑ: "e", を: "o", ん: "n", ゔ: "vu", ゕ: "ka", ゖ: "ke",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゃ: "ya", ゅ: "yu", ょ: "yo", ゎ: "wa",
};
for (const [consonant, row] of Object.entries(ROWS)) [...row].forEach((c, i) => { SOUNDS[c] = consonant + "aiueo"[i]; });
Object.assign(SOUNDS, { し: "shi", ち: "chi", つ: "tsu", ふ: "fu", じ: "ji", ぢ: "ji", づ: "zu" });

// Tecken som bildar ett gemensamt ljud med en liten vokal efter, som ファ (fa) och ティ (ti)
const WITH_SMALL_VOWEL: Record<string, string> = { ぁ: "ふゔつ", ぃ: "ふゔつてで", ぅ: "ふゔつとど", ぇ: "ふゔつしちじ", ぉ: "ふゔつ" };

// Två tecken som blir ett ljud, som きゃ (kya). Ger null om de inte hör ihop.
function pairSound(first: string, small: string) {
  const sound = SOUNDS[first];
  if ("ゃゅょ".includes(small)) {
    if (!sound || sound.length < 2 || !sound.endsWith("i")) return null;
    const start = sound.slice(0, -1);
    return /^(sh|ch|j)/.test(sound) ? start + SOUNDS[small][1] : start + SOUNDS[small];
  }
  if (!WITH_SMALL_VOWEL[small]) return null;
  if (first === "う") return "w" + SOUNDS[small];
  return WITH_SMALL_VOWEL[small].includes(first) ? sound.slice(0, -1) + SOUNDS[small] : null;
}

export interface Sound { text: string; sound: string; note?: string }
// Delar upp kana i ljud
export function sounds(kana: string) {
  const chars = [...kana], plain = chars.map(hiragana), out: Sound[] = [];
  for (let i = 0; i < chars.length; i++) {
    const pair = i + 1 < chars.length ? pairSound(plain[i], plain[i + 1]) : null;
    if (pair) { out.push({ text: chars[i] + chars[i + 1], sound: pair }); i++; }
    else if (plain[i] === "っ") out.push({ text: chars[i], sound: "", note: "kort paus" });
    else if (chars[i] === "ー") out.push({ text: chars[i], sound: "", note: "långt ljud" });
    else out.push({ text: chars[i], sound: SOUNDS[plain[i]] ?? "" });
  }
  return out;
}

// Hela ordet i latinska bokstäver. Liten っ dubblar nästa konsonant och ー förlänger vokalen.
export function latin(kana: string) {
  let out = "", double = false, afterN = false;
  for (const { text, sound } of sounds(kana)) {
    if (hiragana(text) === "っ") { double = true; continue; }
    if (text === "ー") { out += out.at(-1) ?? ""; continue; }
    if (afterN && /^[aiueoy]/.test(sound)) out += "'";   // きんえん: kin'en, inte kinen
    if (double && /^[^aiueon]/.test(sound)) out += sound.startsWith("ch") ? "t" : sound[0];
    out += sound;
    afterN = sound === "n";
    double = false;
  }
  return out;
}

// Läsningen ovanför kanji, utan den del som redan står i kana: 盗ん → 盗(ぬす)ん. Ger par av [text, läsning].
export function ruby(text: string, reading?: string): Ruby[] {
  const sound = hiragana(reading ?? "");
  if (!hasKanji(text) || !sound) return [[text, ""]];
  const same = (a: string, b?: string) => !hasKanji(a) && hiragana(a) === b;
  let start = 0, end = 0;   // antal tecken i början och slutet som är lika
  while (start < text.length && same(text[start], sound[start])) start++;
  while (end < text.length - start - 1 && same(text.at(-1 - end)!, sound.at(-1 - end))) end++;
  const parts: Ruby[] = [
    [text.slice(0, start), ""],
    [text.slice(start, text.length - end), sound.slice(start, sound.length - end)],
    [text.slice(text.length - end), ""],
  ];
  return parts.filter(([part]) => part);
}
