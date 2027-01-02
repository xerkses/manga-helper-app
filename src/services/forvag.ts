// Läser en sida i förväg och översätter den snabbt, och förbättrar sedan översättningen, medan användaren är på sidan före. Resultatet sparas med boken.
import { columnLengths } from "../layout/spalter.ts";
import { isJapanese } from "../language/kana.ts";
import type { ReadBubble, ReadJob, SavedBubble, SavedText, WordsJob, WordsResult } from "../types/types.ts";
import { runJob } from "./arbetare.ts";
import { saveText } from "./bocker.ts";
import { getPage } from "./forbered.ts";
import { coreCount } from "./karnor.ts";
import { progress, translateBubble, translateQuickly } from "./oversattning.ts";
import { grayArea } from "./sida.ts";

export const AHEAD_STEP = "läsa nästa sida";

export function readsAhead() {
  try { return localStorage.getItem("forvag") !== "av"; } catch { return true; }
}
export function setReadsAhead(on: boolean) {
  try { localStorage.setItem("forvag", on ? "på" : "av"); } catch {}
}

// isWanted blir falsk när användaren har gjort något annat under tiden. Ger texten om sidan blev läst.
export async function readInAdvance(file: File | null, id: string, number: number, wordsVersion: number, isWanted: () => boolean, onStep: (text: string) => void): Promise<SavedText | undefined> {
  const { canvas } = await getPage(file, number);
  if (!isWanted()) return;
  const bitmap = await createImageBitmap(canvas);
  if (!isWanted()) { bitmap.close(); return; }
  const bubbles: ReadBubble[] = [], job: ReadJob = { bitmap, attempt: 0, cores: coreCount() };
  await runJob("las", job, { step: AHEAD_STEP, transfer: [bitmap], onStep, onBubble: bubble => bubbles.push(bubble) });
  if (!isWanted() || !bubbles.length) return;
  onStep("Slår upp orden");
  const words: WordsJob = { texts: bubbles.map(b => b.text), columns: bubbles.map(b => columnLengths(grayArea(canvas, b.box))) };
  const result = await runJob<WordsResult>("ord", words, { step: AHEAD_STEP });
  if (!isWanted()) return;
  const saved = bubbles.map((b, i): SavedBubble => ({ ...b, state: "new", words: result.words[i], paused: result.paused[i] }));
  onStep("Översätter bubblorna");
  await translateQuickly(saved, AHEAD_STEP);
  if (!isWanted()) return;
  const text: SavedText = { bubbles: saved, kanji: result.kanji, attempt: 0, wordsVersion };
  await saveText(id, number, text);
  return text;
}

// Översätter sidans repliker i tur och ordning. Var och en sparas direkt, så att inget går förlorat om man bläddrar under tiden.
export const isTranslated = (text: SavedText) => text.bubbles.every(b => b.state === "done" || !isJapanese(b.text));
export async function translateInAdvance(id: string, number: number, text: SavedText, isWanted: () => boolean, onStep: (text: string) => void) {
  for (const [i, b] of text.bubbles.entries()) {
    if (b.state === "done" || !isJapanese(b.text)) continue;
    onStep(progress(b, i + 1, text.bubbles.length));
    const { english, unsure } = await translateBubble(b, isWanted);
    if (!isWanted()) return;
    Object.assign(b, { english, unsure, state: "done", quick: undefined });
    await saveText(id, number, text);
    if (!isWanted()) return;
  }
}
