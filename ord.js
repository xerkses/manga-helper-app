// Arbetare 3: delar upp replikerna i ord och slår upp dem. Avslutas direkt efteråt, så att minnet blir fritt.
import "./vendor/kuromoji/kuromoji.js";
import { hiragana } from "./kana.js";
import { explain, groupTokens, splitText, wantedForms } from "./ordanalys.js";
import { readLine } from "./ordbok.js";
import { withPauses } from "./pauser.js";
import { markLines } from "./spalter.js";

const tokenizer = () => new Promise((done, fail) =>
  self.kuromoji.builder({ dicPath: "vendor/kuromoji/" }).build((error, t) => error ? fail(error) : done(t)));

// Läser en packad textfil rad för rad, så att hela ordlistan aldrig ligger i minnet
async function eachLine(url, use) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Hittar inte " + url);
  const reader = res.body.pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + (value ?? "")).split("\n");
    rest = done ? "" : lines.pop();
    for (const line of lines) if (line) use(line);
    if (done) return;
  }
}

// columns är spalternas längder för varje replik
onmessage = async ({ data: { texts, columns } }) => {
  try {
    const t = await tokenizer(), tokens = texts.map(text => splitText(text, t)), groups = tokens.map(groupTokens);
    const wanted = wantedForms(groups), found = new Map();
    await eachLine("models/ordbok/ord.tsv.gz", line => readLine(line, wanted, found));
    const words = groups.map(g => explain(g, found));
    words.forEach((list, i) => markLines(list, columns[i]));
    const chars = new Set(words.flat().flatMap(w => w.kanji ?? [])), kanji = {};
    if (chars.size) await eachLine("models/ordbok/kanji.tsv.gz", line => {
      const [c, meaning, on, kun] = line.split("\t");
      if (chars.has(c)) kanji[c] = { meaning, on: hiragana(on), kun: kun.replace(/\.([^・-]+)/g, "（$1）") };   // delen inom parentes skrivs med kana
    });
    postMessage({ words, kanji, paused: tokens.map(withPauses) });
  } catch (e) { postMessage({ error: String(e?.message ?? e) }); }
};
