// Delar upp läsningen av ett ord på dess kanji: 寿命, じゅみょう → じゅ + みょう
import { hasKanji, hiragana } from "./kana.ts";
import type { Kanji, KanjiMap } from "../types/types.ts";

const next = (c: string, steps: number) => String.fromCharCode(c.charCodeAt(0) + steps);
// Grundformens sista kana byts i sammansättningar: 取（とる）→ とり
const STEMS: Record<string, string> = { う: "い", く: "き", ぐ: "ぎ", す: "し", つ: "ち", ぬ: "に", ぶ: "び", む: "み", る: "り" };

// Alla sätt som en kanji kan läsas på i ett ord. first är sant för ordets första kanji.
function readings({ on, kun }: Kanji, first: boolean) {
  const found = new Set(on.split("・"));
  for (const reading of kun.replaceAll("-", "").split("・")) {
    const [stem, ending = ""] = reading.replace("）", "").split("（"), last = ending.at(-1) ?? "";
    found.add(stem).add(stem + ending);
    if (last === "る") found.add(stem + ending.slice(0, -1));           // 受（うける）→ うけ
    if (STEMS[last]) found.add(stem + ending.slice(0, -1) + STEMS[last]);
  }
  found.delete("");
  for (const reading of [...found]) {
    if (/.[つちくき]$/.test(reading)) found.add(reading.slice(0, -1) + "っ");   // 学（がく）→ がっ i 学校
  }
  if (!first) for (const reading of [...found]) {
    const start = reading[0], rest = reading.slice(1);
    if (/[かきくけこさしすせそたちつてとはひふへほ]/.test(start)) found.add(next(start, 1) + rest);   // 紙（かみ）→ がみ i 手紙
    if (/[はひふへほ]/.test(start)) found.add(next(start, 2) + rest);                                 // 本（ほん）→ ぽん i 一本
  }
  return found;
}

// Ger en läsning per tecken, eller null om det inte går, som i 今日（きょう）
export function splitReading(text: string, reading: string, kanji: KanjiMap) {
  const chars = [...text].map((c, i, all) => c === "々" ? all[i - 1] : c);   // 々 upprepar tecknet före
  const split = (i: number, rest: string): string[] | null => {
    if (i === chars.length) return rest ? null : [];
    const isKana = !hasKanji(chars[i]);   // som り i 取り引き
    if (!isKana && !kanji[chars[i]]) return null;
    for (const part of isKana ? [hiragana(chars[i])] : readings(kanji[chars[i]], i === 0)) {
      if (!rest.startsWith(part)) continue;
      const others = split(i + 1, rest.slice(part.length));
      if (others) return [part, ...others];
    }
    return null;
  };
  return split(0, reading);
}
