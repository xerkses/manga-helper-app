// Översätter en replik och kontrollerar att det lyckades
import { looksUntranslated } from "../language/oversattkoll.ts";
import type { SavedBubble } from "../types/types.ts";
import { translateText } from "./arbetare.ts";

// isWanted blir falsk när ingen väntar på svaret längre
export async function translateBubble(b: SavedBubble, isWanted: () => boolean, onPartial: (text: string) => void = () => {}) {
  const text = b.paused ?? b.text, words = b.words ?? [];
  let english = await translateText(text, onPartial);
  // Misslyckas den: prova en gång till med tydligt slut, det räcker ibland
  if (isWanted() && looksUntranslated(english, words)) english = await translateText(text.replaceAll("、", "。") + "。", onPartial);
  return { english, unsure: looksUntranslated(english, words) };
}
