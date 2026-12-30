import { download, missingFiles, removeModels, removeOld } from "./modeller.js";
import { latin, script, sounds } from "./kana.js";
const $ = id => document.getElementById(id);
let page = null, bubbles = [], current = -1;
let analyser = null, analysing = null, kanji = {};
let reader = null, translator = null, nextId = 0, loading = null;
const waiting = new Map();   // översättningar som är på gång, id -> bubbla

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Tar minnet slut stänger telefonen sidan utan förvarning. Vi minns bara vilket steg som pågick, aldrig innehåll.
const mark = step => { try { step ? localStorage.setItem("steg", step) : localStorage.removeItem("steg"); } catch {} };
function reportCrash() {
  let step = null;
  try { step = localStorage.getItem("steg"); } catch {}
  mark(null);
  if (step) note(`Appen stängdes förra gången under steget ”${step}”. Troligen tog telefonens minne slut.`);
}
function note(text) { $("note").textContent = text; $("note").hidden = !text; }

// ---- Start och nedladdning ----
async function start() {
  reportCrash();
  if (!("caches" in self)) return note("Appen måste öppnas via https för att kunna spara modellerna.");
  await navigator.serviceWorker?.register("sw.js").catch(() => note("Appen kunde inte sparas för att fungera utan nät."));
  await removeOld();
  await showSetup();
}
const sum = files => files.reduce((n, f) => n + f[1], 0);
const mb = bytes => Math.round(bytes / 1e6) + " MB";
async function showSetup() {
  const missing = await missingFiles();
  $("setup").hidden = !missing.length;
  $("ready").hidden = !!missing.length;
  $("size").textContent = mb(sum(missing));
}
$("get").onclick = async () => {
  const ctl = new AbortController();
  $("get").disabled = true; $("stopget").hidden = $("progress").hidden = false; note("");
  $("stopget").onclick = () => ctl.abort();
  try {
    const missing = await missingFiles(), total = sum(missing);
    let got = 0;
    await navigator.storage?.persist?.();
    await download(missing, n => { got += n; $("progress").value = got / total; $("amount").textContent = `${mb(got)} av ${mb(total)}`; }, ctl.signal);
    $("amount").textContent = "Sparar appen på telefonen …";
    if (!await appSaved()) note("Modellerna är klara och appen går att använda, men den är inte sparad för att starta utan nät än. Öppna den en gång till med nätet på.");
  } catch (e) {
    note(ctl.signal.aborted ? "Nedladdningen avbröts. Färdiga filer är kvar."
      : e?.name === "QuotaExceededError" ? "Det finns inte plats nog på telefonen."
      : "Nedladdningen avbröts. Kontrollera nätet och försök igen. Färdiga filer är kvar.");
  }
  $("get").disabled = false; $("stopget").hidden = $("progress").hidden = true; $("amount").textContent = "";
  await showSetup();
};
// Appen själv sparas av sw.js. Går det fel blir "ready" aldrig klart, så vi väntar högst 20 sekunder.
const appSaved = () => Promise.race([
  navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => true) : false,
  new Promise(done => setTimeout(done, 20000, false)),
]);
$("remove").onclick = async () => { stopTranslator(); await removeModels(); await showSetup(); };

// ---- Läs sidan ----
$("file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  note("");
  try { page = await loadPage(file); }
  catch { return note("Bilden gick inte att öppna. Prova en annan bild."); }
  $("start").hidden = true; $("read").hidden = false;
  $("page").replaceChildren(page);
  readPage();
};
async function loadPage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, Math.sqrt(8e6 / (img.naturalWidth * img.naturalHeight)));
    const c = el("canvas", { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
async function readPage() {
  stopAnalyser(); stopTranslator();   // bara en tung modell i minnet åt gången
  $("err").hidden = true;
  const began = performance.now(), worker = reader = new Worker("las.js", { type: "module" });
  const finish = () => { worker.terminate(); if (reader === worker) reader = null; mark(null); };
  mark("läsa sidan");
  $("status").textContent = "Startar …";
  worker.onerror = () => { finish(); showError("Läsningen kunde inte starta. Försök igen."); };
  worker.onmessage = ({ data }) => {
    if (reader !== worker) return;
    if (data.step) return void ($("status").textContent = data.step);
    finish();
    if (data.error) { console.warn(data.error); return showError("Läsningen misslyckades. Försök igen."); }
    bubbles = data.bubbles.map(b => ({ ...b, state: "new" }));
    drawBubbles();
    if (!bubbles.length) return showError("Jag hittade ingen japansk text. Prova en rakare och skarpare bild.");
    $("status").textContent = `${bubbles.length} bubblor. Tryck på en, börja med 1.`;
    $("time").textContent = `Sidan lästes på ${seconds(began)}.`;
    // Först orden, sedan översättaren: en sak åt gången i minnet
    analyse(bubbles).then(() => setTimeout(() => { if (page && !reader && !analyser && !translator) askTranslator({}); }, 1000));
  };
  const bitmap = await createImageBitmap(page);
  if (reader === worker) worker.postMessage(bitmap, [bitmap]); else bitmap.close();
}
const seconds = began => ((performance.now() - began) / 1000).toFixed(1).replace(".", ",") + " s";
function showError(text) { $("status").textContent = ""; $("err").querySelector("p").textContent = text; $("err").hidden = false; }

function drawBubbles() {
  $("page").querySelectorAll(".bub").forEach(b => b.remove());
  bubbles.forEach((b, i) => {
    const button = el("button", { className: "bub", onclick: () => select(i) }, el("span", { textContent: i + 1 }));
    button.setAttribute("aria-label", `Bubbla ${i + 1}: ${b.text}`);
    button.setAttribute("aria-pressed", i === current);
    for (const [css, v] of [["left", b.box.x], ["top", b.box.y], ["width", b.box.w], ["height", b.box.h]]) button.style[css] = v * 100 + "%";
    $("page").append(button);
  });
}

// ---- Ord för ord ----
function analyse(list) {
  stopAnalyser();
  const worker = analyser = new Worker("ord.js", { type: "module" });
  mark("slå upp orden");
  for (const b of list) { b.words = null; b.wordsNode = null; }
  render();
  return analysing = new Promise(done => {
    const finish = data => {
      worker.terminate();
      if (analyser === worker) {
        analyser = analysing = null; mark(null);
        if (data?.error) console.warn(data.error);
        Object.assign(kanji, data?.kanji);
        list.forEach((b, i) => { b.wordsNode = null; b.words = data?.words?.[i] ?? "error"; });
        render();
      }
      done();
    };
    worker.onerror = () => finish();
    worker.onmessage = ({ data }) => finish(data);
    worker.stop = done;
    worker.postMessage(list.map(b => b.text));
  });
}
function stopAnalyser() { analyser?.terminate(); analyser?.stop(); analyser = analysing = null; }

// Färgar kanji, hiragana och katakana var för sig
const colored = text => (text.match(/[\u3400-\u9fff々]+|[\u3041-\u309f]+|[\u30a1-\u30ff]+|[^\u3400-\u9fff々\u3041-\u309f\u30a1-\u30ff]+/g) ?? []).map(t => el("span", { className: script(t[0]), textContent: t }));
const rubyText = parts => parts.flatMap(([text, reading]) => reading ? [el("ruby", {}, ...colored(text), el("rt", { textContent: reading }))] : colored(text));
const NAMES = { kanji: "Kanji", hiragana: "Hiragana", katakana: "Katakana" };
const legend = () => el("p", { className: "legend" }, ...Object.entries(NAMES).map(([type, name]) => el("span", { className: type, textContent: name })));

// En ruta per tecken: tecknet, hur det låter och vilken sort det är
function signs(w) {
  const tile = (text, type, sound, note) => el("li", {}, el("b", { lang: "ja", className: type, textContent: text }), el("span", { textContent: sound || "–" }), el("small", { textContent: note ?? NAMES[type] }));
  const particle = w.kind === "partikel" && w.text.length === 1 && w.reading !== w.text ? latin(w.reading) : null;   // は läses wa
  return el("ul", { className: "signs" }, ...w.ruby.flatMap(([text, reading]) => reading ? [tile(text, "kanji", latin(reading))]
    : sounds(text).filter(s => script(s.text[0])).map(s => tile(s.text, script(s.text[0]), particle ?? s.sound, s.note && `${NAMES[script(s.text[0])]}, ${s.note}`))));
}

// Uppläsning med enhetens egen röst. Röster som skickar texten till en server används inte.
function speak(text) {
  const synth = window.speechSynthesis, voices = synth?.getVoices() ?? [];
  const voice = voices.find(v => /^ja\b/i.test(v.lang) && v.localService);
  // iPhone kan ge en tom lista första gången, men dess röster finns alltid på enheten
  if (!synth || !voice && (voices.length || !/Apple/.test(navigator.vendor))) return false;
  synth.cancel();
  const say = new SpeechSynthesisUtterance(text);
  say.lang = "ja-JP"; say.rate = .8;
  if (voice) say.voice = voice;
  synth.speak(say);
  return true;
}
function listenButton(text, label) {
  const button = el("button", { className: "listen", textContent: "Lyssna", onclick: () => {
    if (!speak(text)) button.replaceWith(el("small", { textContent: "Enheten saknar en egen japansk röst." }));
  } });
  button.setAttribute("aria-label", label);
  return button;
}
window.speechSynthesis?.getVoices();
function wordList(b) {
  if (b.words === "error") return el("div", {}, el("p", { textContent: "Orden kunde inte slås upp." }), el("button", { textContent: "Försök igen", onclick: () => { stopTranslator(); analyse([b]); } }));
  if (!b.words) return el("p", { textContent: "Slår upp orden …" });
  return el("ol", { className: "words" }, ...b.words.filter(w => w.text).map(wordCard));
}
function wordCard(w) {
  const head = el("p", { className: "word" }, el("span", { lang: "ja" }, ...colored(w.text)), " ", el("small", { textContent: w.kind }));
  const said = el("p", { className: "yomi" }, el("span", { lang: "ja", textContent: w.reading }), " ", el("b", { textContent: latin(w.reading) }), listenButton(w.reading, `Lyssna på ${w.text}`));
  const out = [head, said, signs(w)];
  if (w.base) out.push(el("p", { className: "from" }, "Grundform: ", el("span", { lang: "ja", textContent: w.base + (w.baseReading ? `（${w.baseReading}）` : "") })));
  const meanings = w.meanings.map(m => el("li", { lang: m.sv ? "sv" : "en" }, m.text, ...(m.tags.length ? [" ", el("small", { lang: "sv", textContent: m.tags.join(", ") })] : [])));
  if (!meanings.length) out.push(el("p", { textContent: "Finns inte i ordlistan. Det kan vara ett namn, ett ljud eller ett läsfel." }));
  else out.push(el("ul", { className: meanings.length > 1 ? "" : "one" }, ...meanings.slice(0, 3)));
  if (meanings.length > 3) out.push(el("details", {}, el("summary", { textContent: "Fler betydelser" }), el("ul", {}, ...meanings.slice(3))));
  if (w.endings.length) out.push(el("dl", {}, ...w.endings.flatMap(([text, meaning, base]) => [el("dt", { lang: "ja", textContent: text + (base ? `（${base}）` : "") }), el("dd", { textContent: meaning })])));
  const known = w.kanji.filter(c => kanji[c]);
  if (known.length) out.push(el("details", {}, el("summary", {}, "Kanji: ", el("span", { lang: "ja", textContent: known.join(" ") })), ...known.map(c => el("div", { className: "about" },
    el("b", { lang: "ja", textContent: c }),
    el("div", {}, el("span", { lang: "en", textContent: kanji[c].meaning }),
      ...(kanji[c].on ? [el("small", {}, "Kinesisk läsning: ", el("span", { lang: "ja", textContent: kanji[c].on }))] : []),
      ...(kanji[c].kun ? [el("small", {}, "Japansk läsning: ", el("span", { lang: "ja", textContent: kanji[c].kun }))] : []))))));
  return el("li", {}, ...out);
}

// ---- Översätt ----
function askTranslator(message) {
  if (!translator) {
    const worker = translator = new Worker("oversatt.js", { type: "module" });
    loading = performance.now();
    mark("ladda översättaren");
    const fail = text => {
      if (translator !== worker) return;
      const failed = [...waiting.values()];
      stopTranslator();
      for (const b of failed) { b.state = "error"; b.error = text; }
      render();
    };
    worker.onerror = () => fail("Översättaren kunde inte starta. Försök igen.");
    worker.onmessage = ({ data }) => {
      if (translator !== worker) return;
      if (data.error) { console.warn(data.error); return fail("Översättningen misslyckades. Försök igen."); }
      if (loading) { $("time").textContent += ` Översättaren startade på ${seconds(loading)}.`; loading = null; }
      const b = waiting.get(data.id);
      if (data.partial !== undefined) {
        if (b?.id === data.id) { b.english = data.partial; showEnglish(b); }
        return;
      }
      if (b) { waiting.delete(data.id); if (b.id === data.id) { b.state = "done"; b.english = data.english; render(); } }
      if (!waiting.size) mark(null);
    };
  }
  translator.postMessage(message);
}
// Orden kommer ett i taget. Byt bara ut den texten, så att panelen inte hoppar medan man läser.
function showEnglish(b) {
  const node = document.querySelector("#sheet .en");
  if (node && bubbles[current] === b) node.textContent = b.english; else render();
}
function stopTranslator() { translator?.terminate(); translator = null; loading = null; waiting.clear(); mark(null); }
function restartUnfinished(except) {
  const others = [...waiting.values()].filter(b => b !== except);
  stopTranslator();
  for (const b of others) b.state = "new";
}
function translate(b) {
  b.id = ++nextId; b.state = "loading"; b.english = "";
  waiting.set(b.id, b);
  const id = b.id, ask = () => {
    if (b.id !== id || b.state !== "loading" || !waiting.has(id)) return;
    if (translator && !loading) mark("översätta");
    askTranslator({ id, text: b.text });
  };
  if (analysing) analysing.then(ask); else ask();
  render();
}

// ---- Panelen ----
function select(i) {
  current = i;
  const b = bubbles[i];
  drawBubbles();
  if (b.state === "new") translate(b); else render();
  $("sheet").scrollTop = 0;
  const r = $("page").getBoundingClientRect(), room = innerWidth < 900 ? innerHeight * .5 : innerHeight;
  scrollTo({ top: r.top + scrollY + (b.box.y + b.box.h / 2) * r.height - room / 2, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
}
function render() {
  const sheet = $("sheet"), b = bubbles[current], old = $("edit");
  sheet.hidden = !b;
  document.body.classList.toggle("open", !!b);
  if (!b) return sheet.replaceChildren();
  if (b.editing && old?.bubble === b) return;   // rör inte texten medan den skrivs
  const out = [el("div", { id: "nav" },
    el("button", { textContent: "Förra", disabled: current === 0, onclick: () => select(current - 1) }),
    el("b", { textContent: `${current + 1} av ${bubbles.length}` }),
    el("button", { textContent: "Nästa", disabled: current === bubbles.length - 1, onclick: () => select(current + 1) }),
    el("button", { textContent: "Stäng", onclick: () => { window.speechSynthesis?.cancel(); current = -1; drawBubbles(); render(); } }))];
  if (b.editing) {
    const box = el("textarea", { id: "edit", lang: "ja", rows: 3, value: b.text, bubble: b });
    box.setAttribute("aria-label", "Rätta den japanska texten");
    out.push(box, el("div", { className: "row" },
      el("button", { className: "main", textContent: "Spara och översätt", onclick: () => {
        const text = box.value.trim();
        if (!text) return box.focus();
        b.editing = false; box.bubble = null;
        if (text === b.text) return render();
        b.text = text; b.edited = true;
        // Ordanalysen behöver minnet, så översättaren startas om efteråt
        drawBubbles(); restartUnfinished(b); analyse([b]); translate(b);
      } }),
      el("button", { textContent: "Ångra", onclick: () => { b.editing = false; box.bubble = null; render(); } })));
  } else {
    out.push(el("p", { lang: "ja", className: "jp" }, ...(Array.isArray(b.words) ? b.words.flatMap(w => rubyText(w.ruby)) : [b.text])), el("div", { className: "row" }, listenButton(b.text, "Lyssna på hela repliken")), legend());
    if (b.edited) out.push(el("small", { textContent: "Rättad av dig." }));
    if (b.state === "loading") {
      if (b.english) out.push(el("p", { lang: "en", className: "en", textContent: b.english }));
      out.push(el("p", { textContent: loading ? "Startar översättaren …" : "Översätter …" }));
    }
    if (b.state === "error") out.push(el("p", { textContent: b.error }), el("div", { className: "row" }, el("button", { textContent: "Försök igen", onclick: () => translate(b) })));
    if (b.state === "done") out.push(el("h2", { textContent: "Ungefär på engelska" }), el("p", { lang: "en", className: "en", textContent: b.english || "Översättningen blev tom." }));
    out.push(el("h2", { textContent: "Ord för ord" }), b.wordsNode ??= wordList(b));
    out.push(el("div", { className: "row" }, el("button", { textContent: "Rätta texten", onclick: () => { b.editing = true; render(); $("edit").focus(); } })));
  }
  const top = sheet.scrollTop;
  sheet.replaceChildren(...out);
  sheet.scrollTop = top;
}

$("clear").onclick = () => {
  window.speechSynthesis?.cancel();
  reader?.terminate(); reader = null;
  stopTranslator(); stopAnalyser(); mark(null);
  bubbles = []; kanji = {}; current = -1;
  if (page) page.width = page.height = 0;   // släpper bildminnet direkt
  page = null;
  $("page").replaceChildren(); $("err").hidden = true; $("time").textContent = ""; render();
  $("read").hidden = true; $("start").hidden = false;
  scrollTo(0, 0);
};
$("again").onclick = readPage;
start();
