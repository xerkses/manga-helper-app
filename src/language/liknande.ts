// Gissar vad ett felläst ord ska vara. Katakana som liknar varandra förväxlas lätt, som エ och コ i エミック.
const ALIKE = [
  "コエユニ", "シツ", "ジヅ", "ソンリ", "ノメソ", "クタケワウフ", "アマヤ", "チテ", "ロコ", "ルレ", "ナメ", "ハパバ", "ヒピビ",
  "フプブ", "ヘペベ", "ホポボ", "ッツ", "スヌ", "ラヲフ", "カガヤ", "キギ", "トド", "セサヤ",
];
const isKatakana = (text: string) => /^[\u30a1-\u30fc]+$/.test(text);

// Alla ord som fås när ett tecken byts mot ett som liknar det. Korta ord är för lika varandra för att gissa på.
export function lookalikes(text: string) {
  if (text.length < 3 || !isKatakana(text)) return [];
  return [...text].flatMap((c, i) => {
    const others = new Set(ALIKE.filter(group => group.includes(c)).join("").replaceAll(c, ""));
    return [...others].map(other => text.slice(0, i) + other + text.slice(i + 1));
  });
}
