// Arbetare 3: delar upp replikerna i ord och slår upp dem. Avslutas direkt efteråt, så att minnet blir fritt.
import "../vendor/kuromoji/kuromoji.js";
import type { Tokenizer } from "../vendor/kuromoji/kuromoji.js";
import { hiragana } from "../language/kana.ts";
import { explain, groupTokens, splitText, wantedForms } from "../language/ordanalys.ts";
import { readLine, type Dictionary } from "../language/ordbok.ts";
import { withPauses } from "../language/pauser.ts";
import { eachLine } from "../utils/rader.ts";
import { markLines } from "../layout/spalter.ts";
import { isWord } from "../language/arord.ts";
import type { KanjiMap, WordsJob, WordsResult } from "../types/types.ts";
import { errorText } from "../utils/fel.ts";

const tokenizer = () => new Promise<Tokenizer>((done, fail) =>
  kuromoji.builder({ dicPath: "../vendor/kuromoji/" }).build((error, t) => error ? fail(error) : done(t)));

onmessage = async ({ data: { texts, columns } }: MessageEvent<WordsJob>) => {
  try {
    const t = await tokenizer(), tokens = texts.map(text => splitText(text, t)), groups = tokens.map(groupTokens);
    const wanted = wantedForms(groups), found: Dictionary = new Map();
    await eachLine("models/ordbok/ord.tsv.gz", line => { readLine(line, wanted, found); });
    const words = groups.map(g => explain(g, found));
    words.forEach((list, i) => markLines(list, columns[i]));
    const chars = new Set(words.flat().filter(isWord).flatMap(w => w.kanji)), kanji: KanjiMap = {};
    if (chars.size) await eachLine("models/ordbok/kanji.tsv.gz", line => {
      const [c, meaning, on, kun] = line.split("\t");
      if (chars.has(c)) kanji[c] = { meaning, on: hiragana(on), kun: kun.replace(/\.([^・-]+)/g, "（$1）") };   // delen inom parentes skrivs med kana
    });
    postMessage({ words, kanji, paused: tokens.map(withPauses) } satisfies WordsResult);
  } catch (e) { postMessage({ error: errorText(e) }); }
};
