// Vilken sorts skrivtecken något är, och hur varje kana låter i latinska bokstäver
import { hiragana } from "./ordanalys.js";

const ROWS = {
  "": "あいうえお", k: "かきくけこ", s: "さしすせそ", t: "たちつてと", n: "なにぬねの", h: "はひふへほ", m: "まみむめも", r: "らりるれろ",
  g: "がぎぐげご", z: "ざじずぜぞ", d: "だぢづでど", b: "ばびぶべぼ", p: "ぱぴぷぺぽ",
};
const SOUNDS = { や: "ya", ゆ: "yu", よ: "yo", わ: "wa", ゐ: "i", ゑ: "e", を: "o", ん: "n", ゔ: "vu", ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゃ: "ya", ゅ: "yu", ょ: "yo", ゎ: "wa", ゕ: "ka", ゖ: "ke" };
for (const [consonant, row] of Object.entries(ROWS)) [...row].forEach((c, i) => { SOUNDS[c] = consonant + "aiueo"[i]; });
Object.assign(SOUNDS, { し: "shi", ち: "chi", つ: "tsu", ふ: "fu", じ: "ji", ぢ: "ji", づ: "zu" });

export function script(c) {
  if (/[\u3400-\u9fff々]/.test(c)) return "kanji";
  if (/[\u3041-\u309f]/.test(c)) return "hiragana";
  if (/[\u30a1-\u30ff]/.test(c)) return "katakana";
  return "";
}

// きゃ, ファ och liknande: två tecken som blir ett ljud
function pair(a, b) {
  const first = SOUNDS[a], small = SOUNDS[b];
  if (!first || !"ゃゅょぁぃぅぇぉ".includes(b)) return null;
  if ("ゃゅょ".includes(b)) return !first.endsWith("i") || first.length < 2 ? null : /^(sh|ch|j)/.test(first) ? first.slice(0, -1) + small[1] : first.slice(0, -1) + small;
  if (a === "う") return "w" + small;
  if (["ふ", "ゔ", "つ"].includes(a) || ["し", "ち", "じ"].includes(a) && b === "ぇ" || ["て", "で"].includes(a) && b === "ぃ" || ["と", "ど"].includes(a) && b === "ぅ") return first.slice(0, -1) + small;
  return null;
}

// Delar upp kana i ljud: [{ text, sound, note }]
export function sounds(kana) {
  const chars = [...kana], plain = chars.map(hiragana), out = [];
  for (let i = 0; i < chars.length; i++) {
    const both = pair(plain[i], plain[i + 1]);
    if (both) { out.push({ text: chars[i] + chars[i + 1], sound: both }); i++; }
    else if (plain[i] === "っ") out.push({ text: chars[i], sound: "", note: "kort paus" });
    else if (chars[i] === "ー") out.push({ text: chars[i], sound: "", note: "långt ljud" });
    else out.push({ text: chars[i], sound: SOUNDS[plain[i]] ?? "" });
  }
  return out;
}

// Hela ordet i latinska bokstäver. Liten っ dubblar nästa konsonant och ー förlänger vokalen.
export function latin(kana) {
  let out = "", double = false, afterN = false;
  for (const { text, sound } of sounds(kana)) {
    if (hiragana(text) === "っ") { double = true; continue; }
    if (text === "ー") { out += out.at(-1) ?? ""; continue; }
    const next = double && /^[^aiueon]/.test(sound) ? (sound.startsWith("ch") ? "t" : sound[0]) + sound : sound;
    out += afterN && /^[aiueoy]/.test(next) ? "'" + next : next;
    afterN = sound === "n";
    double = false;
  }
  return out;
}
