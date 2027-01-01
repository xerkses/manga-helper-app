// Skärmen: nedladdning, sidan med bubblor och panelen för den valda bubblan
import { Stopped, jobRunning, runJob, startTranslator, stopJob, stopTranslator, takeCrashedStep, translateText, translatorReady } from "./arbetare.js";
import { bookFile, listBooks, removeAllBooks, removeBook, saveBook, savedText, saveText, updateBook } from "./bocker.js";
import { $, el, icon, megabytes } from "./dom.js";
import { ask } from "./fraga.js";
import { showLibrary } from "./hylla.js";
import { download, missingFiles, removeModels, removeOld } from "./modeller.js";
import { columnLengths } from "./spalter.js";
import { looksUntranslated } from "./oversattkoll.js";
import { legend, sentence, wordList } from "./ordkort.js";
import { listenButton, stopSpeaking } from "./rost.js";
import { grayArea, loadPhoto, makeCover } from "./sida.js";
import { showSkins } from "./skin.js";
import { drag, placeBeside, removeBeside, showCanvas, slideBack, slideTo } from "./blad.js";
import { getPage, keepOnly, prepareAround } from "./forbered.js";
import { watchSwipes } from "./svep.js";

let page = null;       // bilden, som canvas
let turning = false;   // sant medan en sida i PDF:en byts
let pdf = null;        // { file, number, pages, id } när sidan kommer från en PDF. id finns om den är sparad i bokhyllan
let bubbles = [];      // { text, box, words, state, english, ... }
let attempt = 0;       // hur många gånger sidan har lästs om
let current = -1;      // vald bubbla, -1 om ingen
let kanji = {};        // förklaringar av sidans kanji
const WORDS_VERSION = 3;   // höj när orden eller översättningarna blir annorlunda, så görs de sparade om
let wordsReady = Promise.resolve();   // klart när orden är uppslagna, så att översättaren kan vänta på minnet

function note(text) { $("note").textContent = text; $("note").hidden = !text; }

// ---- Start och nedladdning ----
async function start() {
  showSkins();
  await refreshLibrary();
  const crashed = takeCrashedStep();
  if (crashed) note(`Appen stängdes förra gången under steget ”${crashed}”. Troligen tog telefonens minne slut.`);
  if (!("caches" in self)) return note("Appen måste öppnas via https för att kunna spara modellerna.");
  await navigator.serviceWorker?.register("sw.js").catch(() => note("Appen kunde inte sparas för att fungera utan nät."));
  await removeOld();
  await showSetup();
}
const totalSize = files => files.reduce((sum, [, size]) => sum + size, 0);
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

// ---- Bokhyllan ----
async function refreshLibrary() {
  let books = [];
  try { books = await listBooks(); } catch (e) { console.warn(e); }   // går inte i till exempel privat surfning
  showLibrary(books, { onOpen: openBook, onMenu: bookMenu });
}
async function openBook(book) {
  note("");
  const file = await bookFile(book.id).catch(() => null);
  if (!file) return note("Boken gick inte att öppna. Ta bort den och lägg till PDF:en igen.");
  await openPdf({ file, id: book.id, number: Math.min(book.number, book.pages), pages: book.pages });
}
async function bookMenu(book) {
  const text = `Sida ${book.number} av ${book.pages}. Kopian i appen tar ${megabytes(book.size)}. Originalet i Filer påverkas inte om du tar bort boken här.`;
  if (await ask(book.name, text, { keep: "Behåll boken", remove: "Ta bort boken" }) !== "remove") return;
  await removeBook(book.id).catch(() => note("Boken gick inte att ta bort. Försök igen."));
  await refreshLibrary();
}
$("removebooks").onclick = async () => {
  const text = "Kopiorna i appen tas bort, med sparad text och vilken sida du var på. Originalen i Filer påverkas inte.";
  if (await ask("Ta bort alla böcker?", text, { keep: "Behåll böckerna", remove: "Ta bort alla" }) !== "remove") return;
  await removeAllBooks().catch(() => note("Böckerna gick inte att ta bort. Försök igen."));
  await refreshLibrary();
};

// En ny PDF. Den sparas först när den har gått att öppna.
async function addPdf(file) {
  const name = file.name.replace(/\.pdf$/i, "");
  const known = (await listBooks().catch(() => [])).find(book => book.name === name && book.size === file.size);
  if (known) return openBook(known);
  const text = `Då kommer appen ihåg vilken sida du är på och vad som redan är läst. Kopian tar ${megabytes(file.size)} på telefonen och skickas aldrig någonstans.`;
  const answer = await ask(`Spara ”${name}” i bokhyllan?`, text, { save: "Spara i bokhyllan", read: "Läs utan att spara" });
  if (!answer) return;
  await openPdf({ file, number: 1, pages: 1 });
  if (answer === "save" && pdf?.file === file) await keepPdf(name);
}
async function keepPdf(name) {
  const mine = pdf, id = crypto.randomUUID(), status = $("status").textContent;
  $("status").textContent = "Sparar i bokhyllan …";
  try {
    await saveBook({ id, name, size: mine.file.size, cover: makeCover(page), number: 1, pages: mine.pages, opened: Date.now() }, mine.file);
    mine.id = id;
    if (pdf === mine) keepText();   // man hann läsa sidan eller bläddra medan boken sparades
    if (mine.number !== 1) rememberPlace(mine);
  } catch (e) {
    console.warn(e);
    note("Boken gick inte att spara. Det kan vara ont om plats på telefonen.");
    if (pdf === mine) $("status").textContent = "Boken gick inte att spara, men du kan läsa den nu.";
    return;
  }
  if (pdf === mine && $("status").textContent === "Sparar i bokhyllan …") $("status").textContent = status;
  if (!pdf) await refreshLibrary();   // man hann stänga boken
}
const rememberPlace = ({ id, number, pages }) => updateBook(id, { number, pages, opened: Date.now() }).catch(console.warn);

// ---- Öppna ett foto eller en PDF ----
function onPick(input, open) {
  $(input).onchange = e => {
    const file = e.target.files[0];
    e.target.value = "";
    note("");
    if (file) open(file);
  };
}
onPick("pdffile", addPdf);
onPick("photo", async file => {
  try { showPage(await loadPhoto(file)); }
  catch { return note("Bilden gick inte att öppna. Prova en annan bild."); }
  readPage();
});
function showPage(canvas) {
  page = canvas;
  showCanvas(page);
  $("start").hidden = true;
  $("read").hidden = false;
}

// I en PDF bläddrar man fram till rätt sida innan den läses, för läsningen tar tid
async function openPdf(opened) {
  pdf = opened;
  $("start").hidden = true;
  $("read").hidden = $("pdf").hidden = false;
  $("clear").ariaLabel = "Stäng boken";
  await turnTo(pdf.number);
}
async function turnTo(number) {
  if (turning) return;
  turning = true;
  const mine = pdf, side = number > pdf.number ? "next" : "previous", turned = number !== pdf.number;
  forgetText();
  $("status").textContent = "Svep till rätt sida och tryck på Läs sidan.";
  // En förberedd sida visas direkt. Visa bara att man måste vänta om det tar tid, annars blinkar det.
  let text = null;   // det som redan är läst på sidan
  let back = null;   // klart när en halvdragen sida har glidit tillbaka
  const showWaiting = () => {
    if (pdf !== mine) return;
    $("status").textContent = "Öppnar sidan …";
    for (const control of $("pdf").querySelectorAll("button, input")) control.disabled = true;
    if (turned) back = slideBack();
  };
  const looking = pdf.id ? savedText(pdf.id, number).catch(console.warn) : null;
  const waiting = setTimeout(showWaiting, 100);
  if (!turned) showWaiting();   // boken öppnas, så det finns ingen sida att visa än
  try {
    const { canvas, pages } = await getPage(pdf.file, number);
    clearTimeout(waiting);
    await back;
    if (pdf === mine && turned) await slideTo(canvas, side);
    if (pdf !== mine) return;   // PDF:en stängdes under tiden
    Object.assign(pdf, { number, pages });
    text = await looking;
    if (pdf !== mine) return;
    showPage(canvas);
  } catch (e) {
    clearTimeout(waiting);
    if (pdf !== mine) return;
    console.warn(e);
    closePage();
    return note(pdfError(e));
  }
  turning = false;
  showPlace();
  if (text) showSavedText(text);
  if (pdf.id) rememberPlace(pdf);
  prepareAround(pdf.file, number, pdf.pages, (beside, canvas) => placeBeside(canvas, beside > number ? "next" : "previous"));
}
// Knapparna, reglaget och sidnumret under sidan
function showPlace() {
  const { number, pages } = pdf;
  $("status").textContent = "Svep till rätt sida och tryck på Läs sidan.";
  $("previous").disabled = number === 1;
  $("next").disabled = number === pages;
  $("number").disabled = $("readpdf").disabled = false;
  $("slider").disabled = pages === 1;
  $("number").value = number;
  $("number").max = $("slider").max = pages;
  $("slider").value = number;   // efter max, annars stannar den på det gamla största talet
  $("pages").textContent = `av ${pages}`;
}
function pdfError(e) {
  if (e?.name === "PasswordException") return "PDF:en är låst med lösenord och går inte att öppna här.";
  return "PDF:en gick inte att öppna. Den kan vara skadad eller kopieringsskyddad.";
}
$("previous").onclick = () => turnTo(pdf.number - 1);
$("next").onclick = () => turnTo(pdf.number + 1);
watchSwipes($("page"), {
  canSwipe: () => pdf && !turning,
  onDrag: drag,
  onEnd(direction) {
    const number = pdf.number + (direction === "höger" ? 1 : -1);
    if (direction && number >= 1 && number <= pdf.pages) turnTo(number); else slideBack();
  },
});
$("number").onchange = () => {
  const wanted = Math.min(pdf.pages, Math.max(1, Math.round($("number").valueAsNumber) || pdf.number));
  if (wanted === pdf.number) $("number").value = wanted; else turnTo(wanted);
};
$("slider").oninput = () => { $("number").value = $("slider").value; };
$("slider").onchange = () => $("number").onchange();
$("readpdf").onclick = () => { if (turning) return; $("readpdf").disabled = true; readPage(); };

// ---- Den lästa texten sparas med boken ----
function showSavedText(saved) {
  kanji = saved.kanji;
  attempt = saved.attempt ?? 0;
  const isOld = saved.wordsVersion !== WORDS_VERSION;
  bubbles = isOld ? saved.bubbles.map(({ text, box, edited }) => ({ text, box, edited, state: "new" })) : saved.bubbles;
  $("readpdf").disabled = true;
  showBubbles();
  $("time").textContent = "Texten är sparad sedan förra gången.";
  const missing = bubbles.filter(b => !b.words);
  if (missing.length) lookUpWords(missing);
}
function keepText() {
  if (!pdf?.id || !bubbles.length) return;
  const list = bubbles.map(({ text, box, edited, words, paused, english, unsure, state }) =>
    state === "done" ? { text, box, edited, words, paused, state, english, unsure } : { text, box, edited, words, paused, state: "new" });
  saveText(pdf.id, pdf.number, { bubbles: list, kanji, attempt, wordsVersion: WORDS_VERSION }).catch(console.warn);
}
// Sidorna bredvid tar minne som de tunga stegen behöver
function freeNeighbours() {
  removeBeside();
  return keepOnly([pdf?.number]);
}

// ---- Läs sidan ----
async function readPage() {
  stopTranslator();
  $("err").hidden = true;
  $("status").textContent = "Startar …";
  const began = performance.now(), thisPage = page;
  try {
    await freeNeighbours();
    if (page !== thisPage) return;
    const bitmap = await createImageBitmap(page);
    if (page !== thisPage) return bitmap.close();   // sidan togs bort under tiden
    const result = await runJob("las.js", { bitmap, attempt }, { step: "läsa sidan", transfer: [bitmap], onStep: text => { $("status").textContent = text; } });
    bubbles = result.bubbles.map(bubble => ({ ...bubble, state: "new" }));
  } catch (e) {
    if (e instanceof Stopped || page !== thisPage) return;
    console.warn(e);
    return showError("Läsningen misslyckades. Försök igen.");
  }
  if (!bubbles.length) return showError("Jag hittade ingen japansk text." + (pdf ? "" : " Prova en rakare och skarpare bild."));
  showBubbles();
  keepText();
  $("time").textContent = `Sidan lästes på ${secondsSince(began)}.`;
  show(0);
  await lookUpWords(bubbles);
  // Översätt den valda bubblan, men låt telefonen hinna lämna tillbaka minnet först
  setTimeout(() => {
    if (page !== thisPage || jobRunning()) return;
    if (bubbles[current]?.state === "new") translate(bubbles[current]); else warmUpTranslator();
  }, 1000);
}
// Ett nytt försök görs med andra inställningar, se las.js
function readAgain() {
  const samePage = page, next = attempt + 1;
  forgetText();
  page = samePage;
  attempt = next;
  readPage();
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

function showBubbles() {
  drawBubbles();
  $("status").textContent = `${bubbles.length} bubblor. Tryck på en, börja med 1.`;
  $("reread").hidden = false;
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

// Släpper texten och allt som pågår. Bilden syns tills en ny sida är på plats.
function forgetText() {
  stopSpeaking();
  page = null; bubbles = []; attempt = 0; current = -1; kanji = {};
  stopJob();
  stopTranslator();
  drawBubbles();
  $("err").hidden = $("reread").hidden = true;
  $("status").textContent = $("time").textContent = "";
  render();
}
function closePage() {
  if (page) page.width = page.height = 0;   // släpper bildminnet direkt
  forgetText();
  keepOnly([]);
  $("page").replaceChildren();
  pdf = null;
  turning = false;
  $("read").hidden = $("pdf").hidden = true;
  $("clear").ariaLabel = "Ta bort sidan";
  $("start").hidden = false;
  scrollTo(0, 0);
  refreshLibrary();
}
$("clear").onclick = closePage;
$("again").onclick = readAgain;
$("reread").onclick = async () => {
  const text = "Sidan har rättningar som du har gjort. De försvinner om sidan läses om.";
  if (bubbles.some(b => b.edited) && await ask("Läsa om sidan?", text, { keep: "Behåll rättningarna", again: "Läs om sidan" }) !== "again") return;
  readAgain();
};

// ---- Ord och översättning ----
// Slår upp orden i bubblorna i list. Ger ett löfte som alltid blir klart, även om det går fel.
function lookUpWords(list) {
  for (const b of list) { b.words = b.paused = null; b.wordsError = false; b.wordsNode = null; }
  render();
  const job = { texts: list.map(b => b.text), columns: list.map(b => columnLengths(grayArea(page, b.box))) };
  return wordsReady = runJob("ord.js", job, { step: "slå upp orden" }).then(result => {
    Object.assign(kanji, result.kanji);
    list.forEach((b, i) => { b.words = result.words[i]; b.paused = result.paused[i]; });
    keepText();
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
  if (!translatorReady()) await freeNeighbours();
  if (!isCurrent()) return;
  try {
    const onPartial = partial => { if (isCurrent()) { b.english = partial; showPartial(b); } };
    const text = b.paused ?? b.text;
    let english = await translateText(text, onPartial);
    // Misslyckas den: prova en gång till med tydligt slut, det räcker ibland
    if (isCurrent() && looksUntranslated(english, b.words)) english = await translateText(text.replaceAll("、", "。") + "。", onPartial);
    if (!isCurrent()) return;
    b.english = english;
    b.unsure = looksUntranslated(english, b.words);
    b.state = "done";
    keepText();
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
  keepText();
}

// ---- Panelen ----
function select(i) {
  show(i);
  if (bubbles[i].state === "new") translate(bubbles[i]);
}
// Markerar bubblan och öppnar panelen
function show(i) {
  current = i;
  drawBubbles();
  render();
  $("sheet").scrollTop = 0;
  scrollToBubble(bubbles[i]);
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
const iconButton = (name, label, onclick, props = {}) => el("button", { ariaLabel: label, onclick, ...props }, icon(name));
const row = (...children) => el("div", { className: "row" }, ...children);

// Nästa bubbla är åt vänster, för man läser från höger till vänster
function navigation() {
  return el("div", { id: "nav" },
    iconButton("left", "Nästa bubbla", () => select(current + 1), { disabled: current === bubbles.length - 1 }),
    el("b", { textContent: `${current + 1} av ${bubbles.length}` }),
    iconButton("right", "Förra bubblan", () => select(current - 1), { disabled: current === 0 }),
    iconButton("close", "Stäng", () => { stopSpeaking(); current = -1; drawBubbles(); render(); }));
}
function original(b) {
  const out = [
    el("p", { lang: "ja", className: "jp" }, ...(b.words ? sentence(b.words, kanji) : [b.text])),
    row(listenButton(b.text, "Lyssna på hela repliken")),
    legend(),
  ];
  if (b.edited) out.push(el("small", { textContent: "Rättad av dig." }));
  return out;
}
function translation(b) {
  const english = text => el("p", { lang: "en", className: "en", textContent: text });
  if (b.state === "done") {
    const out = [el("h2", { textContent: "Ungefär på engelska" }), english(b.english || "Översättningen blev tom.")];
    if (b.unsure) out.push(el("p", { className: "from", textContent: "Översättaren klarade inte hela repliken. Lita hellre på orden nedanför." }));
    return out;
  }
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
  return row(el("button", { className: "edit", onclick: () => { b.editing = true; render(); $("edit").focus(); } }, icon("pen"), "Rätta texten"));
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
