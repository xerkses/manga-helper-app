// Översätter repliker och kontrollerar att det lyckades. Först översätts alla snabbt, sedan förbättras de en i taget.
import { isJapanese } from "../language/kana.ts";
import { looksUntranslated } from "../language/oversattkoll.ts";
import type { QuickJob, QuickResult, SavedBubble } from "../types/types.ts";
import { runJob, Stopped, translateText } from "./arbetare.ts";

const source = (b: SavedBubble) => b.paused ?? b.text;

// Den snabba översättaren. Går det fel gör det inget, för den noggranna klarar sig utan.
export async function translateQuickly(bubbles: SavedBubble[], step = "översätta snabbt") {
  const list = bubbles.filter(b => b.state !== "done" && isJapanese(b.text));
  if (!list.length) return;
  try {
    const { english } = await runJob<QuickResult>("snabb", { texts: list.map(source) } satisfies QuickJob, { step });
    list.forEach((b, i) => { b.quick = looksUntranslated(english[i], b.words ?? []) ? undefined : english[i]; });
  } catch (e) {
    if (e instanceof Stopped) throw e;
    console.warn(e);
  }
}

// Den noggranna översättaren. isWanted blir falsk när ingen väntar på svaret längre.
export async function translateBubble(b: SavedBubble, isWanted: () => boolean, onPartial: (text: string) => void = () => {}) {
  const text = source(b), words = b.words ?? [];
  let english = await translateText(text, onPartial);
  // Misslyckas den: prova en gång till med tydligt slut, det räcker ibland
  if (isWanted() && looksUntranslated(english, words)) english = await translateText(text.replaceAll("、", "。") + "。", onPartial);
  const failed = !english || looksUntranslated(english, words);
  if (failed && b.quick) return { english: b.quick, unsure: false };
  return { english, unsure: failed };
}

export const progress = (b: SavedBubble, number: number, total: number) =>
  `${b.quick ? "Förbättrar" : "Översätter"} ${number} av ${total} bubblor`;
