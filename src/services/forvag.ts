// Läser en sida i förväg, medan användaren är på sidan före. Resultatet sparas med boken.
import { columnLengths } from "../layout/spalter.ts";
import type { ReadBubble, ReadJob, WordsJob, WordsResult } from "../types/types.ts";
import { runJob } from "./arbetare.ts";
import { saveText } from "./bocker.ts";
import { getPage } from "./forbered.ts";
import { coreCount } from "./karnor.ts";
import { grayArea } from "./sida.ts";

export const AHEAD_STEP = "läsa nästa sida";

export function readsAhead() {
  try { return localStorage.getItem("forvag") !== "av"; } catch { return true; }
}
export function setReadsAhead(on: boolean) {
  try { localStorage.setItem("forvag", on ? "på" : "av"); } catch {}
}

// isWanted blir falsk när användaren har gjort något annat under tiden. Ger true om sidan blev läst.
export async function readInAdvance(file: File, id: string, number: number, wordsVersion: number, isWanted: () => boolean) {
  const { canvas } = await getPage(file, number);
  if (!isWanted()) return false;
  const bitmap = await createImageBitmap(canvas);
  if (!isWanted()) { bitmap.close(); return false; }
  const bubbles: ReadBubble[] = [], job: ReadJob = { bitmap, attempt: 0, cores: coreCount() };
  await runJob("las", job, { step: AHEAD_STEP, transfer: [bitmap], onBubble: bubble => bubbles.push(bubble) });
  if (!isWanted() || !bubbles.length) return false;
  const words: WordsJob = { texts: bubbles.map(b => b.text), columns: bubbles.map(b => columnLengths(grayArea(canvas, b.box))) };
  const result = await runJob<WordsResult>("ord", words, { step: AHEAD_STEP });
  if (!isWanted()) return false;
  const saved = bubbles.map((b, i) => ({ ...b, state: "new" as const, words: result.words[i], paused: result.paused[i] }));
  await saveText(id, number, { bubbles: saved, kanji: result.kanji, attempt: 0, wordsVersion });
  return true;
}
