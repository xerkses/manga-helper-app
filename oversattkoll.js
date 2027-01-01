// Den lilla översättaren ger ibland upp och skriver av japanskan i stället för att översätta
import { hasKanji, latin } from "./kana.js";

const KANA = /[ぁ-ゖァ-ヺ]/;

// words är replikens ord. Två av dem skrivna som de låter, som futatsu och kachi, är ingen översättning.
// Ett enda kan vara ett namn, och korta ord liknar engelska.
export function looksUntranslated(english, words) {
  if (hasKanji(english) || KANA.test(english)) return true;
  const written = new Set(english.toLowerCase().match(/[a-z]+/g));
  const sounds = new Set((words ?? []).map(word => latin(word.reading ?? "").toLowerCase()).filter(sound => sound.length >= 4));
  return [...sounds].filter(sound => written.has(sound)).length >= 2;
}
