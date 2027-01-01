// I manga står replikerna ofta utan skiljetecken, för där visar varje ny spalt en paus. Översättaren behöver
// pauserna för att förstå, så här sätts ett 、 ut där grammatiken visar att en ny del börjar.
import type { Token } from "../vendor/kuromoji/kuromoji.js";

const is = (token: Token, pos: string, ...kinds: string[]) => token.pos === pos && (!kinds.length || kinds.includes(token.pos_detail_1));

// Ord som avslutar en mening: よ, ぞ, です, ます och だ. En del av dem kan följas av partiklar som hör till.
const isEnding = (t: Token) =>
  is(t, "助詞", "終助詞")
  || is(t, "助動詞") && ["です", "ます", "だ"].includes(t.surface_form) && t.conjugated_form === "基本形";
const isPerson = (t: Token) => is(t, "名詞", "代名詞");   // efter 好きだよ hör 君 ofta ihop med det som redan är sagt
const startsNew = (t: Token) => is(t, "接続詞") || is(t, "感動詞") || t.surface_form === "また";
const belongsToBefore = (t: Token) =>
  is(t, "助詞") || is(t, "助動詞") || is(t, "記号")
  || is(t, "動詞", "非自立", "接尾") || is(t, "名詞", "非自立", "接尾");

function isPause(before: Token, after: Token) {
  if (belongsToBefore(after) || is(before, "記号") || isPerson(after)) return false;
  if (isEnding(before) || is(before, "感動詞")) return true;
  if (before.surface_form === "か") return startsNew(after);
  return (is(before, "名詞") || before.conjugated_form === "基本形") && startsNew(after);
}

export const withPauses = (tokens: Token[]) =>
  tokens.map((t, i) => t.surface_form + (tokens[i + 1] && isPause(t, tokens[i + 1]) ? "、" : "")).join("");
