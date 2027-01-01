// Visar tecken stort på ett rutnät och ritar dem streck för streck
import { $, el, icon } from "./dom.js";
import { eachLine } from "./rader.js";

const SVG = "http://www.w3.org/2000/svg", SECONDS = .7;   // tid per streck

// lines är texten under tecknet
export async function showBig(text, lines) {
  const dialog = $("big"), close = () => dialog.close();
  const squares = el("div", { className: "squares", lang: "ja" }, ...[...text].map(() => el("span")));
  const count = el("p");
  const again = el("button", { onclick: () => draw(squares) }, icon("again"), "Rita igen");
  again.hidden = true;
  dialog.replaceChildren(squares, count, ...lines.filter(Boolean).map(line => el("p", { textContent: line })),
    again, el("button", { textContent: "Stäng", onclick: close }));
  dialog.onclick = event => { if (event.target === dialog) close(); };   // tryck utanför rutan
  dialog.showModal();

  const strokes = await findStrokes(text).catch(error => { console.warn(error); return {}; });
  [...text].forEach((c, i) => squares.children[i].append(strokes[c] ? drawing(strokes[c]) : el("i", { textContent: c })));
  const total = [...text].reduce((sum, c) => sum + (strokes[c]?.length ?? NaN), 0);
  if (!total) return count.textContent = "Strecken finns inte för det här tecknet.";
  count.textContent = `${total} streck`;
  again.hidden = false;
  draw(squares);
}

// Ger { tecken: [streck, ...] }, där varje streck är en linje i en ruta på 109 × 109
async function findStrokes(text) {
  const left = new Set(text), found = {};
  await eachLine("models/streck.tsv.gz", line => {
    if (!left.delete(line[0])) return false;
    found[line[0]] = line.split("\t").slice(1);
    return left.size === 0;
  });
  return found;
}

// Varje streck finns två gånger: blekt som mall, och ett som ritas ovanpå
function drawing(strokes) {
  const shape = (tag, props) => {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
    return node;
  };
  const svg = shape("svg", { viewBox: "0 0 109 109", "aria-hidden": "true" });
  const lines = strokes.map(d => shape("path", { d, pathLength: 1, class: "stroke" }));
  svg.append(...strokes.map(d => shape("path", { d, class: "faint" })), ...lines);
  lines.forEach((line, i) => {
    // Numret står strax före streckets början
    const start = line.getPointAtLength(0), next = line.getPointAtLength(4), inside = value => Math.min(105, Math.max(5, value));
    const number = shape("text", { x: inside(start.x - (next.x - start.x) * 1.3), y: inside(start.y - (next.y - start.y) * 1.3) });
    number.textContent = i + 1;
    svg.append(number);
  });
  return svg;
}

// Ritar strecken ett i taget. Den som har valt mindre rörelse ser hela tecknet direkt.
function draw(squares) {
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  squares.querySelectorAll(".stroke").forEach((line, i) => {
    line.getAnimations().forEach(animation => animation.cancel());
    if (calm) return;
    // Genomskinligt fram till starten, annars syns de runda ändarna som prickar
    line.animate([{ strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: .02 }, { strokeDashoffset: 0, opacity: 1 }], { duration: SECONDS * 800, delay: SECONDS * 1000 * i, fill: "backwards" });
  });
}
