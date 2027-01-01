// Läser en packad textfil rad för rad, så att hela filen aldrig ligger i minnet. Slutar när use ger true.
import { appUrl } from "./adress.ts";

export async function eachLine(path: string, use: (line: string) => unknown) {
  const res = await fetch(appUrl(path));
  if (!res.ok || !res.body) throw new Error("Hittar inte " + path);
  const reader = res.body.pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + (value ?? "")).split("\n");
    rest = done ? "" : lines.pop()!;
    for (const line of lines) if (line && use(line)) return reader.cancel();
    if (done) return;
  }
}
