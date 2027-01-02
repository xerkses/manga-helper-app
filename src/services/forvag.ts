// Läser en sida i förväg och översätter dess första bubbla, medan användaren är på sidan före. Resultatet sparas med boken.
import { columnLengths } from "../layout/spalter.ts";
import { isJapanese } from "../language/kana.ts";
import type { ReadBubble, ReadJob, SavedText, WordsJob, WordsResult } from "../types/types.ts";
import { runJob } from "./arbetare.ts";
import { saveText } from "./bocker.ts";
import { getPage } from "./forbered.ts";
import { coreCount } from "./karnor.ts";
import { translateBubble } from "./oversattning.ts";
import { grayArea } from "./sida.ts";

export const AHEAD_STEP = "läsa nästa sida";

export function readsAhead() {
  try { return localStorage.getItem("forvag") !== "av"; } catch { return true; }
}
export function setReadsAhead(on: boolean) {
  try { localStorage.setItem("forvag", on ? "på" : "av"); } catch {}
}

// isWanted blir falsk när användaren har gjort något annat under tiden. Ger texten om sidan blev läst.
export async function readInAdvance(file: File, id: string, number: number, wordsVersion: number, isWanted: () => boolean): Promise<SavedText | undefined> {
  const { canvas } = await getPage(file, number);
  if (!isWanted()) return;
  const bitmap = await createImageBitmap(canvas);
  if (!isWanted()) { bitmap.close(); return; }
  const bubbles: ReadBubble[] = [], job: ReadJob = { bitmap, attempt: 0, cores: coreCount() };
  await runJob("las", job, { step: AHEAD_STEP, transfer: [bitmap], onBubble: bubble => bubbles.push(bubble) });
  if (!isWanted() || !bubbles.length) return;
  const words: WordsJob = { texts: bubbles.map(b => b.text), columns: bubbles.map(b => columnLengths(grayArea(canvas, b.box))) };
  const result = await runJob<WordsResult>("ord", words, { step: AHEAD_STEP });
  if (!isWanted()) return;
  const saved = bubbles.map((b, i) => ({ ...b, state: "new" as const, words: result.words[i], paused: result.paused[i] }));
  const text: SavedText = { bubbles: saved, kanji: result.kanji, attempt: 0, wordsVersion };
  await saveText(id, number, text);
  return text;
}

// Den första repliken är klar när man bläddrar dit, så att man kan läsa den medan de andra översätts
const firstBubble = (text: SavedText) => text.bubbles.find(b => isJapanese(b.text));
export const needsFirst = (text: SavedText, wordsVersion: number) => text.wordsVersion === wordsVersion && firstBubble(text)?.state === "new";
export async function translateFirst(id: string, number: number, text: SavedText, isWanted: () => boolean) {
  const first = firstBubble(text);
  if (!first) return;
  const { english, unsure } = await translateBubble(first, isWanted);
  if (!isWanted()) return;
  Object.assign(first, { english, unsure, state: "done" });
  await saveText(id, number, text);
}
