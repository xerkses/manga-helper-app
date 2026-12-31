// Skärmen: nedladdning, sidan med bubblor och panelen för den valda bubblan
import { Stopped, jobRunning, runJob, startTranslator, stopJob, stopTranslator, takeCrashedStep, translateText, translatorReady } from "./arbetare.js";
import { $, el } from "./dom.js";
import { download, missingFiles, removeModels, removeOld } from "./modeller.js";
import { legend, sentence, wordList } from "./ordkort.js";
import { listenButton, stopSpeaking } from "./rost.js";
import { isPdf, loadPdfPage, loadPhoto } from "./sida.js";

let page = null;       // bilden, som canvas
let pdf = null;        // { file, number, pages } när sidan kommer från en PDF
let bubbles = [];      // { text, box, words, state, english, ... }
let current = -1;      // vald bubbla, -1 om ingen
let kanji = {};        // förklaringar av sidans kanji
let wordsReady = Promise.resolve();   // klart när orden är uppslagna, så att översättaren kan vänta på minnet

function note(text) { $("note").textContent = text; $("note").hidden = !text; }

// ---- Start och nedladdning ----
async function start() {
  const crashed = takeCrashedStep();
  if (crashed) note(`Appen stängdes förra gången under steget ”${crashed}”. Troligen tog telefonens minne slut.`);
  if (!("caches" in self)) return note("Appen måste öppnas via https för att kunna spara modellerna.");
  await navigator.serviceWorker?.register("sw.js").catch(() => note("Appen kunde inte sparas för att fungera utan nät."));
  await removeOld();
  await showSetup();
}
const totalSize = files => files.reduce((sum, [, size]) => sum + size, 0);
const megabytes = bytes => Math.round(bytes / 1e6) + " MB";
async function showSetup() {
  const missing = await missingFiles();
  $("setup").hidden = !missing.length;
  $("ready").hidden = !!missing.length;
  $("size").textContent = megabytes(totalSize(missing));
}

$("get").onclick = async () => {
  const stopper = new AbortController();
  $("stopget").onclick = () => stopper.abort();
  $("get").disabled = true;
  $("stopget").hidden = $("progress").hidden = false;
  note("");
  try {
    await downloadMissing(stopper.signal);
    $("amount").textContent = "Sparar appen på telefonen …";
    if (!await appSaved()) note("Modellerna är klara och appen går att använda, men den är inte sparad för att starta utan nät än. "
      + "Öppna den en gång till med nätet på.");
  } catch (e) {
    note(downloadError(e, stopper.signal));
  }
  $("get").disabled = false;
  $("stopget").hidden = $("progress").hidden = true;
  $("amount").textContent = "";
  await showSetup();
};
async function downloadMissing(signal) {
  const missing = await missingFiles(), total = totalSize(missing);
  let received = 0;
  await navigator.storage?.persist?.();
  await download(missing, bytes => {
    received += bytes;
    $("progress").value = received / total;
    $("amount").textContent = `${megabytes(received)} av ${megabytes(total)}`;
  }, signal);
}
function downloadError(e, signal) {
  if (signal.aborted) return "Nedladdningen avbröts. Färdiga filer är kvar.";
  if (e?.name === "QuotaExceededError") return "Det finns inte plats nog på telefonen.";
  return "Nedladdningen avbröts. Kontrollera nätet och försök igen. Färdiga filer är kvar.";
}
// Appen själv sparas av sw.js. Går det fel blir "ready" aldrig klart, så vi väntar högst 20 sekunder.
const appSaved = () => Promise.race([
  navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => true) : false,
  new Promise(done => setTimeout(done, 20000, false)),
]);
$("remove").onclick = async () => { stopTranslator(); await removeModels(); await showSetup(); };

// ---- Öppna ett foto eller en PDF ----
$("file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  note("");
  if (isPdf(file)) return openPdf(file);
  try { showPage(await loadPhoto(file)); }
  catch { return note("Bilden gick inte att öppna. Prova en annan bild."); }
  readPage();
};
function showPage(canvas) {
  page = canvas;
  $("page").replaceChildren(page);
  $("start").hidden = true;
  $("read").hidden = false;
}

// I en PDF bläddrar man fram till rätt sida innan den läses, för läsningen tar tid
async function openPdf(file) {
  pdf = { file, number: 1, pages: 1 };
  $("start").hidden = true;
  $("read").hidden = $("pdf").hidden = false;
  $("clear").textContent = "Stäng PDF:en";
  await turnTo(1);
}
async function turnTo(number) {
  const mine = pdf;
  forgetPage();
  $("status").textContent = "Öppnar sidan …";
  for (const control of $("pdf").querySelectorAll("button, input")) control.disabled = true;
  try {
    const { canvas, pages } = await loadPdfPage(pdf.file, number);
    if (pdf !== mine) return;   // PDF:en stängdes under tiden
    Object.assign(pdf, { number, pages });
    showPage(canvas);
    $("status").textContent = "Bläddra till rätt sida och tryck på Läs sidan.";
  } catch (e) {
    if (pdf !== mine) return;
    console.warn(e);
    closePage();
    return note(pdfError(e));
  }
  $("previous").disabled = number === 1;
  $("next").disabled = number === pdf.pages;
  $("number").disabled = $("readpdf").disabled = false;
  $("number").value = number;
  $("number").max = pdf.pages;
  $("pages").textContent = `av ${pdf.pages}`;
}
function pdfError(e) {
  if (e?.name === "PasswordException") return "PDF:en är låst med lösenord och går inte att öppna här.";
  return "PDF:en gick inte att öppna. Den kan vara skadad eller kopieringsskyddad.";
}
$("previous").onclick = () => turnTo(pdf.number - 1);
$("next").onclick = () => turnTo(pdf.number + 1);
$("number").onchange = () => {
  const wanted = Math.min(pdf.pages, Math.max(1, Math.round($("number").valueAsNumber) || pdf.number));
  if (wanted === pdf.number) $("number").value = wanted; else turnTo(wanted);
};
$("readpdf").onclick = () => { $("readpdf").disabled = true; readPage(); };

// ---- Läs sidan ----
async function readPage() {
  stopTranslator();
  $("err").hidden = true;
  $("status").textContent = "Startar …";
  const began = performance.now(), thisPage = page;
  try {
    const bitmap = await createImageBitmap(page);
    if (page !== thisPage) return bitmap.close();   // sidan togs bort under tiden
    const result = await runJob("las.js", bitmap, { step: "läsa sidan", transfer: [bitmap], onStep: text => { $("status").textContent = text; } });
    bubbles = result.bubbles.map(bubble => ({ ...bubble, state: "new" }));
  } catch (e) {
    if (e instanceof Stopped || page !== thisPage) return;
    console.warn(e);
    return showError("Läsningen misslyckades. Försök igen.");
  }
  drawBubbles();
  if (!bubbles.length) return showError("Jag hittade ingen japansk text." + (pdf ? "" : " Prova en rakare och skarpare bild."));
  $("status").textContent = `${bubbles.length} bubblor. Tryck på en, börja med 1.`;
  $("time").textContent = `Sidan lästes på ${secondsSince(began)}.`;
  await lookUpWords(bubbles);
  // Starta översättaren i förväg, men låt telefonen hinna lämna tillbaka minnet först
  setTimeout(() => { if (page === thisPage && !jobRunning()) warmUpTranslator(); }, 1000);
}
async function warmUpTranslator() {
  const began = performance.now();
  if (translatorReady()) return;
  try { await startTranslator(); } catch { return; }
  $("time").textContent += ` Översättaren startade på ${secondsSince(began)}.`;
}
const secondsSince = began => ((performance.now() - began) / 1000).toFixed(1).replace(".", ",") + " s";
function showError(text) {
  $("status").textContent = "";
  $("err").querySelector("p").textContent = text;
  $("err").hidden = false;
}

function drawBubbles() {
  $("page").querySelectorAll(".bub").forEach(button => button.remove());
  bubbles.forEach(({ text, box }, i) => {
    const button = el("button", { className: "bub", ariaLabel: `Bubbla ${i + 1}: ${text}`, ariaPressed: i === current, onclick: () => select(i) },
      el("span", { textContent: i + 1 }));
    const percent = part => part * 100 + "%";
    Object.assign(button.style, { left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h) });
    $("page").append(button);
  });
}

// Släpper sidan och allt som hör till den
function forgetPage() {
  stopSpeaking();
  if (page) page.width = page.height = 0;   // släpper bildminnet direkt
  page = null; bubbles = []; current = -1; kanji = {};
  stopJob();
  stopTranslator();
  $("page").replaceChildren();
  $("err").hidden = true;
  $("status").textContent = $("time").textContent = "";
  render();
}
function closePage() {
  forgetPage();
  pdf = null;
  $("read").hidden = $("pdf").hidden = true;
  $("clear").textContent = "Ta bort sidan";
  $("start").hidden = false;
  scrollTo(0, 0);
}
$("clear").onclick = closePage;
$("again").onclick = readPage;

// ---- Ord och översättning ----
// Slår upp orden i bubblorna i list. Ger ett löfte som alltid blir klart, även om det går fel.
function lookUpWords(list) {
  for (const b of list) { b.words = null; b.wordsError = false; b.wordsNode = null; }
  render();
  return wordsReady = runJob("ord.js", list.map(b => b.text), { step: "slå upp orden" }).then(result => {
    Object.assign(kanji, result.kanji);
    list.forEach((b, i) => { b.words = result.words[i]; });
  }).catch(e => {
    if (e instanceof Stopped) return;
    console.warn(e);
    for (const b of list) b.wordsError = true;
  }).then(render);
}

async function translate(b) {
  const attempt = b.attempt = {};   // ett nytt försök gör att svaret på det förra inte används
  const isCurrent = () => b.attempt === attempt && bubbles.includes(b);
  b.state = "loading";
  b.english = "";
  render();
  await wordsReady;
  if (!isCurrent()) return;
  try {
    const english = await translateText(b.text, partial => { if (isCurrent()) { b.english = partial; showPartial(b); } });
    if (!isCurrent()) return;
    b.english = english;
    b.state = "done";
  } catch (e) {
    if (!isCurrent()) return;
    if (!(e instanceof Stopped)) console.warn(e);
    b.state = e instanceof Stopped ? "new" : "error";   // avbrutna översätts nästa gång bubblan väljs
  }
  render();
}
// Översättningen kommer ett ord i taget. Byt bara ut den texten, så att panelen inte hoppar medan man läser.
function showPartial(b) {
  const node = document.querySelector("#sheet .en");
  if (bubbles[current] !== b) return;
  if (node) node.textContent = b.english; else render();
}

// Orden behöver minnet, så översättaren stoppas och startas igen efteråt
function redoWords(b) {
  stopTranslator();
  lookUpWords([b]);
  if (b.state !== "done") translate(b);
}
function correct(b, text) {
  b.text = text;
  b.edited = true;
  b.state = "new";
  drawBubbles();
  redoWords(b);
}

// ---- Panelen ----
function select(i) {
  current = i;
  const b = bubbles[i];
  drawBubbles();
  if (b.state === "new") translate(b); else render();
  $("sheet").scrollTop = 0;
  scrollToBubble(b);
}
function scrollToBubble({ box }) {
  const area = $("page").getBoundingClientRect();
  const visible = innerWidth < 900 ? innerHeight * .5 : innerHeight;   // på smal skärm täcker panelen nederdelen
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  scrollTo({ top: area.top + scrollY + (box.y + box.h / 2) * area.height - visible / 2, behavior: calm ? "auto" : "smooth" });
}

function render() {
  const sheet = $("sheet"), b = bubbles[current];
  sheet.hidden = !b;
  document.body.classList.toggle("open", !!b);
  if (!b) return sheet.replaceChildren();
  if (b.editing && $("edit")?.bubble === b) return;   // rör inte texten medan den skrivs
  const scrolled = sheet.scrollTop;
  sheet.replaceChildren(navigation(), ...(b.editing ? editor(b) : [...original(b), ...translation(b), ...wordSection(b), editButton(b)]));
  sheet.scrollTop = scrolled;
}
const button = (text, onclick, props = {}) => el("button", { textContent: text, onclick, ...props });
const row = (...children) => el("div", { className: "row" }, ...children);

function navigation() {
  return el("div", { id: "nav" },
    button("Förra", () => select(current - 1), { disabled: current === 0 }),
    el("b", { textContent: `${current + 1} av ${bubbles.length}` }),
    button("Nästa", () => select(current + 1), { disabled: current === bubbles.length - 1 }),
    button("Stäng", () => { stopSpeaking(); current = -1; drawBubbles(); render(); }));
}
function original(b) {
  const out = [
    el("p", { lang: "ja", className: "jp" }, ...(b.words ? sentence(b.words) : [b.text])),
    row(listenButton(b.text, "Lyssna på hela repliken")),
    legend(),
  ];
  if (b.edited) out.push(el("small", { textContent: "Rättad av dig." }));
  return out;
}
function translation(b) {
  const english = text => el("p", { lang: "en", className: "en", textContent: text });
  if (b.state === "done") return [el("h2", { textContent: "Ungefär på engelska" }), english(b.english || "Översättningen blev tom.")];
  if (b.state === "error") return [el("p", { textContent: "Översättningen misslyckades. Försök igen." }), row(button("Försök igen", () => translate(b)))];
  if (b.state !== "loading") return [];
  const status = el("p", { textContent: translatorReady() ? "Översätter …" : "Startar översättaren …" });
  return b.english ? [english(b.english), status] : [status];
}
function wordSection(b) {
  const title = el("h2", { textContent: "Ord för ord" });
  if (b.wordsError) return [title, el("p", { textContent: "Orden kunde inte slås upp." }), row(button("Försök igen", () => redoWords(b)))];
  if (!b.words) return [title, el("p", { textContent: "Slår upp orden …" })];
  b.wordsNode ??= wordList(b.words, kanji);   // sparas, så att det man har fällt ut förblir öppet
  return [title, b.wordsNode];
}
function editButton(b) {
  return row(button("Rätta texten", () => { b.editing = true; render(); $("edit").focus(); }));
}
function editor(b) {
  const box = el("textarea", { id: "edit", lang: "ja", rows: 3, value: b.text, bubble: b, ariaLabel: "Rätta den japanska texten" });
  const close = () => { b.editing = false; box.bubble = null; };
  const save = () => {
    const text = box.value.trim();
    if (!text) return box.focus();
    close();
    if (text === b.text) render(); else correct(b, text);
  };
  return [box, row(button("Spara och översätt", save, { className: "main" }), button("Ångra", () => { close(); render(); }))];
}

start();
