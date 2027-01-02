// Skärmen: nedladdning, sidan med bubblor och panelen för den valda bubblan
import { Stopped, interruptTranslation, jobRunning, runJob, startTranslator, stopJob, stopTranslator, takeCrashedStep, translatorReady } from "./services/arbetare.ts";
import { bookFile, listBooks, removeAllBooks, removeBook, removeText, saveBook, savedText, saveText, updateBook } from "./services/bocker.ts";
import { $, el, icon, megabytes } from "./utils/dom.ts";
import { ask } from "./components/fraga.ts";
import { showLibrary } from "./components/hylla.ts";
import { calmerHint, coreCount } from "./services/karnor.ts";
import { addPhotos, createPaperBook, cutOutPages, isPaperBook, openPaperBook, pageCount, removePhoto } from "./services/fysiskbok.ts";
import { cameraIsOpen, takePhoto } from "./components/kamera.ts";
import { download, missingFiles, removeModels, removeOld } from "./services/modeller.ts";
import { columnLengths } from "./layout/spalter.ts";
import { progress, translateBubble, translateQuickly } from "./services/oversattning.ts";
import { grip, watchPanelDrag } from "./components/panel.ts";
import { legend, sentence, wordList } from "./components/ordkort.ts";
import { listenButton, stopSpeaking } from "./components/rost.ts";
import { grayArea, loadPhoto, makeCover } from "./services/sida.ts";
import { showAheadChoice, showSpeeds } from "./components/fart.ts";
import { closeSettings, englishFirst, openSettings, showEnglishChoice } from "./components/installningar.ts";
import { showSkins } from "./components/skin.ts";
import { showModeChoice, subtitle, subtitlesOn, watchTaps } from "./components/undertext.ts";
import { drag, placeBeside, removeBeside, showCanvas, slideBack, slideTo, type Beside } from "./components/blad.ts";
import { fitsSpread, isOnRight, isSpread, layOut, movement, stepsAround, stepToOther, stepToSpread, watchScreen } from "./components/uppslag.ts";
import { getPage, keepOnly, prepareAround } from "./services/forbered.ts";
import { AHEAD_STEP, readInAdvance, readsAhead, isTranslated, translateInAdvance } from "./services/forvag.ts";
import { watchSwipes } from "./components/svep.ts";
import { isJapanese } from "./language/kana.ts";
import type { Book, Bubble, KanjiMap, ReadBubble, ReadJob, ReadResult, SavedBubble, SavedText, WordsJob, WordsResult } from "./types/types.ts";

let page: HTMLCanvasElement | null = null;
let turning = false;   // sant medan en sida i boken byts
let waiting = false;   // sant när sidbytet tar så lång tid att det måste synas
// file är null för en fysisk bok. id finns om texten sparas, i bokhyllan eller för en fysisk bok bara i minnet.
interface OpenBook { file: File | null; number: number; pages: number; id?: string; coverAlone?: boolean }
let book: OpenBook | null = null;   // null när sidan är ett enstaka foto
let bubbles: Bubble[] = [];
let reading = false;   // sant medan sidan läses. Ord och översättning får vänta, för de ryms inte i minnet samtidigt.
let attempt = 0;       // hur många gånger sidan har lästs om
let current = -1;      // vald bubbla, -1 om ingen
let latest = 0;        // bubblan som valdes senast, för att kunna öppna panelen igen
let kanji: KanjiMap = {};   // förklaringar av sidans kanji
const WORDS_VERSION = 7;   // höj när orden eller översättningarna blir annorlunda, så görs de sparade om
let wordsReady: Promise<void> = Promise.resolve();   // klart när orden är uppslagna, så att översättaren kan vänta på minnet

function note(text: string) { $("note").textContent = text; $("note").hidden = !text; }

$("opensettings").onclick = () => openSettings(false);
$("readsettings").onclick = () => openSettings(true);

// ---- Start och nedladdning ----
async function start() {
  showSkins();
  showSpeeds();
  showAheadChoice(on => {
    if (on) return void workAhead();
    stopAhead();
    if (book && !reading) prepareNeighbours(book);   // de släpptes om nästa sida höll på att läsas
  });
  showEnglishChoice(render);
  showModeChoice(() => {
    controlsShown = false;
    if (subtitlesOn() && bubbles.length && current < 0) select(latest); else render();
    arrangePages();
  });
  watchScreen(arrangePages);
  await refreshLibrary();
  const crashed = takeCrashedStep();
  if (crashed) note(`Appen stängdes förra gången under steget ”${crashed}”. Troligen tog telefonens minne slut.`
    + calmerHint() + (crashed === AHEAD_STEP ? " Du kan också stänga av Läs nästa sida i förväg." : ""));
  if (!("caches" in self)) return note("Appen måste öppnas via https för att kunna spara modellerna.");
  await navigator.serviceWorker?.register("sw.js").catch(() => note("Appen kunde inte sparas för att fungera utan nät."));
  await removeOld();
  await showSetup();
}
const totalSize = (files: Awaited<ReturnType<typeof missingFiles>>) => files.reduce((sum, [, size]) => sum + size, 0);
async function showSetup() {
  const missing = await missingFiles();
  $("setup").hidden = !missing.length;
  $("ready").hidden = !!missing.length;
  $("size").textContent = megabytes(totalSize(missing));
}

$("get").onclick = async () => {
  const stopper = new AbortController();
  $("stopget").onclick = () => stopper.abort();
  $<HTMLButtonElement>("get").disabled = true;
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
  $<HTMLButtonElement>("get").disabled = false;
  $("stopget").hidden = $("progress").hidden = true;
  $("amount").textContent = "";
  await showSetup();
};
async function downloadMissing(signal: AbortSignal) {
  const missing = await missingFiles(), total = totalSize(missing);
  let received = 0;
  await navigator.storage?.persist?.();
  await download(missing, bytes => {
    received += bytes;
    $<HTMLProgressElement>("progress").value = received / total;
    $("amount").textContent = `${megabytes(received)} av ${megabytes(total)}`;
  }, signal);
}
function downloadError(e: unknown, signal: AbortSignal) {
  if (signal.aborted) return "Nedladdningen avbröts. Färdiga filer är kvar.";
  if (errorName(e) === "QuotaExceededError") return "Det finns inte plats nog på telefonen.";
  return "Nedladdningen avbröts. Kontrollera nätet och försök igen. Färdiga filer är kvar.";
}
const errorName = (e: unknown) => e instanceof Error ? e.name : "";
// Appen själv sparas av sw.ts. Går det fel blir "ready" aldrig klart, så vi väntar högst en minut.
const appSaved = () => Promise.race([
  navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => true) : false,
  new Promise<boolean>(done => setTimeout(done, 60000, false)),
]);
$("remove").onclick = async () => { closeSettings(); stopTranslator(); await removeModels(); await showSetup(); };

// ---- Bokhyllan ----
async function refreshLibrary() {
  showLibrary(await listBooks(), { onOpen: openBook, onMenu: bookMenu });
}
async function openBook(book: Book) {
  note("");
  if (isPaperBook(book.id)) return openPhotographed(book);
  const file = await bookFile(book.id).catch(() => null);
  if (!file) return note("Boken gick inte att öppna. Ta bort den och lägg till PDF:en igen.");
  await showBook({ file, id: book.id, number: Math.min(book.number, book.pages), pages: book.pages, coverAlone: book.coverAlone });
}
async function openPhotographed(book: Book) {
  await openPaperBook(book).catch(console.warn);
  if (!pageCount()) return note("Boken gick inte att öppna. Ta bort den och fota den igen.");
  await showBook({ file: null, id: book.id, number: Math.min(book.number, pageCount()), pages: pageCount(), coverAlone: book.coverAlone });
}
async function bookMenu(book: Book) {
  const text = `Sida ${book.number} av ${book.pages}. ` + (isPaperBook(book.id)
    ? `Fotona tar ${megabytes(book.size)} på telefonen och skickas aldrig någonstans. De försvinner helt om du tar bort boken.`
    : `Kopian i appen tar ${megabytes(book.size)}. Originalet i Filer påverkas inte om du tar bort boken här.`);
  if (await ask(book.name, text, { keep: "Behåll boken", remove: "Ta bort boken" }) !== "remove") return;
  await removeBook(book.id).catch(() => note("Boken gick inte att ta bort. Försök igen."));
  await refreshLibrary();
}
$("removebooks").onclick = async () => {
  closeSettings();
  const text = "Kopiorna i appen tas bort, med sparad text och vilken sida du var på. Originalen i Filer påverkas inte, men fotade böcker försvinner helt.";
  if (await ask("Ta bort alla böcker?", text, { keep: "Behåll böckerna", remove: "Ta bort alla" }) !== "remove") return;
  await removeAllBooks().catch(() => note("Böckerna gick inte att ta bort. Försök igen."));
  await refreshLibrary();
};

// En ny PDF. Den sparas först när den har gått att öppna.
async function addPdf(file: File) {
  const name = file.name.replace(/\.pdf$/i, "");
  const known = (await listBooks()).find(book => book.name === name && book.size === file.size);
  if (known) return openBook(known);
  const text = "Då kommer appen ihåg vilken sida du är på och vad som redan är läst. "
    + `Kopian tar ${megabytes(file.size)} på telefonen och skickas aldrig någonstans.`;
  const answer = await ask(`Spara ”${name}” i bokhyllan?`, text, { save: "Spara i bokhyllan", read: "Läs utan att spara" });
  if (!answer) return;
  await showBook({ file, number: 1, pages: 1 });
  if (answer === "save" && book?.file === file) await keepPdf(name, book, file, page!);
}
async function keepPdf(name: string, mine: OpenBook, file: File, firstPage: HTMLCanvasElement) {
  const id = crypto.randomUUID();
  showWork("Sparar i bokhyllan");
  try {
    await saveBook({ id, name, size: file.size, cover: makeCover(firstPage), number: 1, pages: mine.pages, opened: Date.now() }, file);
    mine.id = id;
    if (book === mine) keepText();   // man hann läsa sidan eller bläddra medan boken sparades
    if (mine.number !== 1) rememberPlace({ ...mine, id });
  } catch (e) {
    console.warn(e);
    note("Boken gick inte att spara. Det kan vara ont om plats på telefonen.");
    if (book === mine) setStatus("Boken gick inte att spara, men du kan läsa den nu.");
    return;
  }
  if (book === mine && $("status").textContent === "Sparar i bokhyllan") showWork("");
  if (!book) await refreshLibrary();   // man hann stänga boken
}
const rememberPlace = ({ id, number, pages }: OpenBook & { id: string }) => updateBook(id, { number, pages, opened: Date.now() }).catch(console.warn);

// ---- Öppna ett foto eller en PDF ----
function onPick(id: string, open: (file: File) => void) {
  const input = $<HTMLInputElement>(id);
  input.onchange = () => {
    const file = input.files?.[0];
    input.value = "";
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
function showPage(canvas: HTMLCanvasElement, other: Beside | null = null) {
  page = canvas;
  layOutPage(canvas);
  showCanvas(canvas, other);
  showReader();
}

// ---- Två sidor bredvid varandra i läget Undertext ----
const showsSpread = (canvas: HTMLCanvasElement) => subtitlesOn() && fitsSpread(canvas);
const onRight = (number: number) => !book || isOnRight(number, book.coverAlone ?? true);
const layOutPage = (canvas: HTMLCanvasElement) => layOut(canvas, showsSpread(canvas), onRight(book?.number ?? 1));
// Den andra sidan i samma uppslag, eller null om den inte finns
async function otherPage({ file }: OpenBook, number: number, pages: number): Promise<Beside | null> {
  const steps = onRight(number) ? 1 : -1, wanted = number + steps;
  if (wanted < 1 || wanted > pages) return null;
  try { return { canvas: (await getPage(file, wanted)).canvas, steps }; }
  catch (e) { console.warn(e); return null; }
}
// Lägger om sidorna när skärmen vrids, läget byts eller sidorna paras ihop annorlunda
async function arrangePages() {
  if (!page || turning) return;
  const shown = page, opened = book;
  layOutPage(shown);
  showTools();
  makeRoom();
  if (!opened || !isSpread()) return;
  const other = await otherPage(opened, opened.number, opened.pages);
  if (other && page === shown && !turning) placeBeside(other);
}
const canPair = () => isSpread() && !!book;
function pairDifferently() {
  if (!book) return;
  book.coverAlone = !(book.coverAlone ?? true);
  if (book.id) updateBook(book.id, { coverAlone: book.coverAlone }).catch(console.warn);
  arrangePages();
}

function showReader() {
  $("start").hidden = true;
  $("read").hidden = false;
  $("placetext").textContent = book ? `Sida ${book.number} av ${book.pages}` : "Foto";
  showTools();
}

// ---- Fysisk bok ----
// Man fotar en sida eller ett uppslag i taget medan man läser
const isPaper = () => book?.file === null;
const NOT_SAVED = "Fotona gick inte att spara. Det kan vara ont om plats på telefonen.";
$("paper").onclick = photographPages;
// Lägger till sidor sist i den öppna boken. Är ingen bok öppen börjar en ny.
async function photographPages() {
  if (cameraIsOpen() || turning || reading) return;
  note("");
  const mine = book;
  stopAhead();   // kameran och modellerna ska inte dela på minnet
  stopTranslator();
  try {
    const photo = await takePhoto();
    if (!photo) return void workAhead();
    if (!mine) setBusy(true);
    const photos = await cutOutPages(photo.image, photo.isSpread);
    if (!mine) {
      const { book: created, saved } = await createPaperBook(photos, await listBooks());
      if (!saved) note(NOT_SAVED);
      return await showBook({ file: null, id: created.id, number: 1, pages: created.pages }, true);
    }
    if (book !== mine) return;   // boken stängdes under tiden
    const first = pageCount() + 1;
    if (!await addPhotos(photos)) note(NOT_SAVED);
    mine.pages = pageCount();
    await turnTo(first, true);
  } catch (e) {
    console.warn(e);
    await ask("Kameran gick inte att använda", cameraError(e), { ok: "Stäng" });
    workAhead();
  } finally { setBusy(false); }
}
const setBusy = (busy: boolean) => { $<HTMLButtonElement>("paper").disabled = busy; };
function cameraError(e: unknown) {
  if (errorName(e) === "NotAllowedError") return "Appen får inte använda kameran. Försök igen och välj Tillåt, eller ändra det i telefonens inställningar. Du kan också fota som vanligt och välja Öppna foto.";
  return "Försök igen, eller fota som vanligt och välj Öppna foto.";
}
async function removePaperPage() {
  const mine = book;
  if (!mine || turning) return;
  if (await ask("Ta bort sidan?", "Fotot och texten slängs.", { keep: "Behåll sidan", remove: "Ta bort sidan" }) !== "remove" || book !== mine) return;
  forgetText();
  removeBeside();
  await keepOnly([]);   // de andra sidorna får nya nummer
  await removePhoto(mine.number);
  if (!pageCount()) {
    if (mine.id) await removeBook(mine.id).catch(console.warn);
    return closePage();
  }
  mine.pages = pageCount();
  mine.number = Math.min(mine.number, mine.pages);
  await turnTo(mine.number);
}

// I en bok bläddrar man fram till rätt sida innan den läses, för läsningen tar tid
async function showBook(opened: OpenBook, readNow = false) {
  book = opened;
  showReader();
  $("clear").ariaLabel = "Stäng boken";
  await turnTo(opened.number, readNow);
}
async function turnTo(number: number, readNow = false) {
  if (turning || !book) return;
  turning = true;
  const mine = book, turned = number !== book.number;
  const readDirectly = readNow || number === nextInTurn;   // appen var på väg dit, så användaren ska inte behöva trycka på Läs sidan
  forgetText();
  setStatus("Svep till sidan du vill läsa.");
  // En förberedd sida visas direkt. Visa bara att man måste vänta om det tar tid, annars blinkar det.
  let text: SavedText | undefined;   // det som redan är läst på sidan
  let back: Promise<void> | null = null;   // klart när en halvdragen sida har glidit tillbaka
  const showWaiting = () => {
    if (book !== mine) return;
    setStatus("Öppnar sidan …");
    waiting = true;
    showTools();
    if (turned) back = slideBack();
  };
  const looking = mine.id ? savedText(mine.id, number).catch(e => { console.warn(e); return undefined; }) : undefined;
  const timer = setTimeout(showWaiting, 100);
  if (!turned) showWaiting();   // boken öppnas, så det finns ingen sida att visa än
  try {
    const { canvas, pages } = await getPage(mine.file, number);
    const spread = showsSpread(canvas), other = spread ? await otherPage(mine, number, pages) : null;
    clearTimeout(timer);
    await back;
    if (book === mine && turned) {
      const { steps, slide } = movement(mine.number, number, onRight(number), spread);
      await slideTo([{ canvas, steps }, ...(other ? [{ canvas: other.canvas, steps: steps + other.steps }] : [])], slide);
    }
    if (book !== mine) return;   // PDF:en stängdes under tiden
    Object.assign(mine, { number, pages });
    text = await looking;
    if (book !== mine) return;
    showPage(canvas, other);
  } catch (e) {
    clearTimeout(timer);
    if (book !== mine) return;
    console.warn(e);
    closePage();
    return note(mine.file ? pdfError(e) : "Fotot gick inte att öppna. Försök igen.");
  }
  turning = waiting = false;
  setStatus("Svep till sidan du vill läsa.");
  if (text) showSavedText(text);
  if (mine.id) rememberPlace({ ...mine, id: mine.id });
  prepareNeighbours(mine);
  if (!text && readDirectly) readPage(); else showTools();
}
function prepareNeighbours({ file, number, pages }: OpenBook) {
  const around = stepsAround().map(steps => number + steps).filter(beside => beside >= 1 && beside <= pages);
  prepareAround(file, number, around, (beside, canvas) => placeBeside({ canvas, steps: beside - number }));
}
function pdfError(e: unknown) {
  if (errorName(e) === "PasswordException") return "PDF:en är låst med lösenord och går inte att öppna här.";
  return "PDF:en gick inte att öppna. Den kan vara skadad eller kopieringsskyddad.";
}
// Ett steg framåt eller bakåt i PDF:en. Ger false om det inte finns någon sida där.
function turnBy(steps: number, readNow = false) {
  const number = (book?.number ?? 0) + steps;
  if (isPaper() && number > book!.pages) photographPages();   // efter den sista sidan fotar man nästa
  if (!book || number < 1 || number > book.pages) return false;
  turnTo(number, readNow);
  return true;
}
// Knapparna och svepet byter hela uppslaget när två sidor visas
function stepsTo(direction: 1 | -1) {
  if (!isSpread() || !book) return direction;
  const steps = stepToSpread(direction);
  return book.number + steps ? steps : 1 - book.number;   // bredvid omslaget finns ingen sida
}
$("previous").onclick = () => turnBy(stepsTo(-1));
$("next").onclick = () => turnBy(stepsTo(1));
watchSwipes($("page"), {
  canSwipe: () => !!book && !turning,
  onDrag: drag,
  onEnd(direction) {
    if (!direction || !turnBy(stepsTo(direction === "höger" ? 1 : -1))) slideBack();
  },
});
function turnToWritten() {
  const box = $<HTMLInputElement>("number");
  if (!book) return;
  const wanted = Math.min(book.pages, Math.max(1, Math.round(box.valueAsNumber) || book.number));
  if (wanted === book.number) box.value = String(wanted); else turnTo(wanted);
}
$("slider").oninput = () => { $<HTMLInputElement>("number").value = $<HTMLInputElement>("slider").value; };
$("number").oninput = () => { $<HTMLInputElement>("slider").value = $<HTMLInputElement>("number").value; };
// Sidnumret överst öppnar en ruta där man kan hoppa långt
$("place").onclick = () => {
  if (isBare()) return showControls(true);
  if (!book || turning) return;
  const numberBox = $<HTMLInputElement>("number"), slider = $<HTMLInputElement>("slider");
  numberBox.max = slider.max = String(book.pages);
  numberBox.value = slider.value = String(book.number);   // efter max, annars stannar reglaget på det gamla största talet
  $("pages").textContent = `av ${book.pages}`;
  openDialog("goto", answer => { if (answer) turnToWritten(); });
};
$("readpdf").onclick = () => { if (!turning) readPage(); };
function openDialog(id: string, onAnswer: (answer: string) => void) {
  const dialog = $<HTMLDialogElement>(id);
  dialog.returnValue = "";
  dialog.onclose = () => onAnswer(dialog.returnValue);
  dialog.showModal();
}

// ---- Raden längst ned ----
function showTools() {
  if (turning && !waiting) return;   // raden ändras först när den nya sidan är på plats, annars blinkar den
  document.body.classList.toggle("bare", isBare());
  const hasText = !!bubbles.length, isChosen = current >= 0, number = book?.number ?? 1;
  const disable = (id: string, disabled: boolean) => { $<HTMLButtonElement>(id).disabled = disabled; };
  $("tools").hidden = !page && !book || !book && !hasText;
  $("nav").hidden = !isChosen;
  $("next").hidden = $("previous").hidden = !book;
  const isLast = number + stepsTo(1) > (book?.pages ?? 1), takesPhoto = isPaper() && isLast;
  $("next").replaceChildren(icon(takesPhoto ? "camera" : "nextpage"));
  $("next").ariaLabel = takesPhoto ? "Fota nästa sida" : "Nästa sida";
  disable("next", waiting || (takesPhoto ? reading : isLast));
  disable("previous", waiting || number + stepsTo(-1) < 1);
  $("readpdf").hidden = !book || hasText || isChosen;
  disable("readpdf", waiting || reading || !$("err").hidden);
  $("begin").hidden = !hasText || isChosen;
  $("begin").textContent = `Visa bubbla ${latest + 1}`;
  $("count").textContent = `${current + 1} av ${bubbles.length}`;
  disable("left", current === bubbles.length - 1);
  disable("right", current === 0);
  disable("place", waiting || !book && !isBare());
  $("more").style.visibility = (hasText || isPaper() || canPair()) && !reading && !waiting ? "" : "hidden";
}
// I läget Undertext är knapparna gömda medan man läser. Ett tryck på sidnumret tar fram dem, och ett på sidan gömmer dem.
let controlsShown = false;
const isBare = () => subtitlesOn() && !controlsShown && (reading || !!bubbles.length);
function showControls(shown: boolean) {
  controlsShown = shown;
  showTools();
  makeRoom();
}
watchTaps(() => {
  if (turning || reading || bubbles[current]?.editing) return;
  if (controlsShown && bubbles.length) return showControls(false);
  if (current < bubbles.length - 1) return select(current + 1);
  if (bubbles.length || !$("err").hidden) turnBy(1, true);   // sidan är slut, eller saknar text
});
// Nästa bubbla är åt vänster, för man läser från höger till vänster
$("left").onclick = () => select(current + 1);
$("right").onclick = () => select(current - 1);
$("begin").onclick = () => select(latest);
$("more").onclick = () => {
  if (!bubbles.length && !isPaper() && !canPair()) return;
  $("fix").hidden = current < 0;
  $("reread").hidden = !bubbles.length;
  $("removepage").hidden = !isPaper();
  $("pair").hidden = !canPair();
  openDialog("menu", answer => {
    if (answer === "fix") startEditing();
    if (answer === "again") askToReadAgain();
    if (answer === "removepage") removePaperPage();
    if (answer === "pair") pairDifferently();
  });
};

// ---- Den lästa texten sparas med boken ----
function showSavedText(saved: SavedText) {
  kanji = saved.kanji;
  attempt = saved.attempt ?? 0;
  const isOld = saved.wordsVersion !== WORDS_VERSION;
  bubbles = isOld ? saved.bubbles.map(({ text, box, guessed, edited }) => ({ text, box, guessed, edited, state: "new" })) : saved.bubbles;
  showBubbles();
  $("time").textContent = "Texten är redan läst.";
  const missing = bubbles.filter(b => !b.words);
  if (missing.length) lookUpWords(missing);
  if (subtitlesOn()) select(0);
  workAhead();
}
function keepText() {
  if (!book?.id || !bubbles.length) return;
  const list = bubbles.map(({ text, box, guessed, edited, words, paused, quick, english, unsure, state }): SavedBubble =>
    state === "done" ? { text, box, guessed, edited, words, paused, state, english, unsure } : { text, box, guessed, edited, words, paused, quick, state: "new" });
  saveText(book.id, book.number, { bubbles: list, kanji, attempt, wordsVersion: WORDS_VERSION }).catch(console.warn);
}
// Sidorna bredvid tar minne som de tunga stegen behöver
function freeNeighbours() {
  const other = isSpread() ? stepToOther() : 0;   // den andra sidan i uppslaget syns och ska vara kvar
  removeBeside(other);
  return keepOnly(book ? [book.number, book.number + other] : []);
}

// ---- Läs sidan ----
async function readPage() {
  stopTranslator();
  $("err").hidden = true;
  showWork("Förbereder läsningen");
  const began = performance.now(), thisPage = page;
  if (!thisPage) return;
  let took = "", notJapanese = false;
  reading = true;
  showTools();
  try {
    await freeNeighbours();
    if (page !== thisPage) return;
    const bitmap = await createImageBitmap(thisPage);
    if (page !== thisPage) return bitmap.close();   // sidan togs bort under tiden
    const cores = coreCount(), job: ReadJob = { bitmap, attempt, cores };
    const onBubble = (bubble: ReadBubble) => { if (page === thisPage) addBubble(bubble); };   // den sista kan komma när man just har bläddrat
    ({ notJapanese } = await runJob<ReadResult>("las", job, { step: "läsa sidan", transfer: [bitmap], onStep: showWork, onBubble }));
    took = `${secondsSince(began)} med ${cores === 1 ? "1 kärna" : cores + " kärnor"}`;
  } catch (e) {
    if (e instanceof Stopped || page !== thisPage) return;
    console.warn(e);
    reading = false;
    bubbles = []; current = -1;
    drawBubbles();
    render();
    return showError("Läsningen misslyckades. Försök igen." + calmerHint());
  }
  reading = false;
  if (!bubbles.length && book?.id) removeText(book.id, book.number).catch(console.warn);   // annars kommer den förra läsningen tillbaka
  if (!bubbles.length && notJapanese) return showError("Texten verkar inte vara på japanska. Appen kan bara läsa japanska.");
  if (!bubbles.length) return showError("Jag hittade ingen japansk text." + (book ? "" : " Prova en rakare och skarpare bild."));
  showBubbles();
  if (notJapanese) setStatus("Det mesta är inte på japanska");
  keepText();
  $("time").textContent = `Sidan lästes på ${took}.`;
  await lookUpWords(bubbles);
  if (readsAhead() && !notJapanese) return workAhead();
  // Översätt den valda bubblan, men låt telefonen hinna lämna tillbaka minnet först
  await pause(1000);
  if (page !== thisPage || jobRunning() || cameraIsOpen()) return;
  if (bubbles[current]?.state === "new") translate(bubbles[current]); else warmUpTranslator();
}
const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

// ---- Arbeta i förväg ----
// Läser nästa sida och översätter den snabbt, så att den finns när man bläddrar. Förbättrar sedan översättningen på
// den här sidan och sist på nästa.
// Läsaren och översättaren turas om, för båda ryms inte i minnet.
let ahead: object | null = null;   // byts när arbetet ska avbrytas
let nextInTurn = 0;                // sidan som appen är på väg att läsa, 0 om ingen
let workingOnNext = false;        // då är minnet upptaget, så den här sidans översättningar får vänta
async function workAhead() {
  if (!readsAhead() || reading || !bubbles.length || cameraIsOpen()) return;
  const mine = ahead = {}, isWanted = () => ahead === mine, opened = book;
  await pause(1000);   // man kanske bara bläddrar förbi, och telefonen ska hinna lämna tillbaka minnet
  if (!isWanted()) return;
  if (opened && opened.number < opened.pages) nextInTurn = opened.number + 1;
  await wordsReady;
  while (isWanted() && bubbles.some(b => b.state === "loading")) await pause(200);   // användaren väntar på en egen översättning
  const nextText = await nextPageText(opened, isWanted);
  while (isWanted()) {
    const isNew = (b: Bubble) => b.state === "new";
    const next = bubbles.slice(Math.max(0, current)).find(isNew) ?? bubbles.find(isNew);   // den valda först och sedan framåt
    if (bubbles.some(b => b.state === "loading")) await pause(200);   // användaren väntar på en egen översättning
    else if (!next) break;
    else {
      await translate(next);
      if (next.state === "error") return;   // försök inte med alla de andra
    }
  }
  if (!isWanted() || !opened?.id) return;
  if (nextText && !isTranslated(nextText)) {
    workingOnNext = true;
    try {
      await translateInAdvance(opened.id, nextInTurn, nextText, isWanted, showNextWork);
      if (isWanted()) $("time").textContent += " Nästa sida är klar.";
    } catch (e) {
      if (!(e instanceof Stopped)) console.warn(e);
    }
    if (!isWanted()) return;
    workingOnNext = false;
  }
  stopTranslator();   // sidorna bredvid behöver minnet
  showTranslating();
  prepareNeighbours(opened);
}
// Nästa sidas text. Är sidan inte läst läses den nu.
async function nextPageText(opened: OpenBook | null, isWanted: () => boolean) {
  if (!isWanted() || !opened?.id || !nextInTurn) return;
  try {
    const saved = await savedText(opened.id, nextInTurn);
    if (saved) return saved.wordsVersion === WORDS_VERSION ? saved : undefined;
    if (!isWanted()) return;
    workingOnNext = true;
    stopTranslator();
    await freeNeighbours();
    await pause(1000);
    if (!isWanted()) return;
    const text = await readInAdvance(opened.file, opened.id, nextInTurn, WORDS_VERSION, isWanted, showNextWork);
    await pause(1000);   // minnet ska hinna bli fritt innan översättaren startar
    if (isWanted()) workingOnNext = false;
    return text;
  } catch (e) {
    if (!(e instanceof Stopped)) console.warn(e);
    if (isWanted()) workingOnNext = false;
  }
}
function stopAhead() {
  ahead = null;
  nextInTurn = 0;
  if (workingOnNext) { stopJob(); stopTranslator(); showWork(""); }
  workingOnNext = false;
}
// En bubbla som just har lästs. De andra och panelen rörs inte, så att det går att trycka på dem under tiden.
function addBubble(bubble: ReadBubble) {
  bubbles.push({ ...bubble, state: "new" });
  if (bubbles.length === 1) return show(0);
  $("page").append(bubbleButton(bubble, bubbles.length - 1));
  showTools();
}
// Ett nytt försök görs med andra inställningar, se las.ts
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
  showWork("Startar översättaren");
  try { await startTranslator(); } catch { return showTranslating(); }
  showTranslating();
  $("time").textContent += ` Översättaren startade på ${secondsSince(began)}.`;
}
const secondsSince = (began: number) => ((performance.now() - began) / 1000).toFixed(1).replace(".", ",") + " s";
function showError(text: string) {
  setStatus("");
  $("err").querySelector("p")!.textContent = text;
  $("err").hidden = false;
  showTools();
}

// ---- Raden under sidnumret ----
// Visar vad modellerna gör, och annars det som gäller för sidan
let status = "";
function setStatus(text: string) {
  status = text;
  showWork("");
}
function showWork(text: string) { $("status").textContent = text || status; }
const showNextWork = (text: string) => showWork(text + " nästa sida");
function showTranslating() {
  const done = bubbles.filter(b => b.state === "done").length, working = bubbles.find(b => b.state === "loading");
  showWork(working ? progress(working, done + 1, bubbles.length) : "");
}

function showBubbles() {
  drawBubbles();
  setStatus(bubbles.length === 1 ? "1 bubbla" : `${bubbles.length} bubblor`);
  showTools();
}
function drawBubbles() {
  $("page").querySelectorAll(".bub").forEach(button => button.remove());
  $("page").append(...bubbles.map(bubbleButton));
}
function bubbleButton({ text, box }: ReadBubble, i: number) {
  const button = el("button", { className: "bub", ariaLabel: `Bubbla ${i + 1}: ${text}`, ariaPressed: String(i === current), onclick: () => select(i) },
    el("span", { textContent: String(i + 1) }));
  const percent = (part: number) => part * 100 + "%";
  Object.assign(button.style, { left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h) });
  return button;
}

// Släpper texten och allt som pågår. Bilden syns tills en ny sida är på plats.
function forgetText() {
  stopSpeaking();
  controlsShown = false;
  page = null; bubbles = []; attempt = 0; current = -1; latest = 0; kanji = {}; reading = false;
  stopAhead();
  stopJob();
  stopTranslator();
  drawBubbles();
  $("err").hidden = true;
  setStatus("");
  $("time").textContent = "";
  render();
}
function closePage() {
  if (page) page.width = page.height = 0;   // släpper bildminnet direkt
  forgetText();
  keepOnly([]);
  $("page").replaceChildren();
  book = null;
  turning = waiting = false;
  $("read").hidden = true;
  showTools();
  $("clear").ariaLabel = "Ta bort sidan";
  $("start").hidden = false;
  scrollTo(0, 0);
  refreshLibrary();
}
$("clear").onclick = closePage;
$("again").onclick = readAgain;
async function askToReadAgain() {
  const text = "Sidan har rättningar som du har gjort. De försvinner om sidan läses om.";
  if (bubbles.some(b => b.edited) && await ask("Läsa om sidan?", text, { keep: "Behåll rättningarna", again: "Läs om sidan" }) !== "again") return;
  readAgain();
}

// ---- Ord och översättning ----
// Slår upp orden i bubblorna i list och översätter dem snabbt. Ger ett löfte som alltid blir klart, även om det går fel.
function lookUpWords(list: Bubble[]) {
  for (const b of list) { b.words = b.paused = null; b.wordsError = false; b.wordsNode = null; }
  render();
  const image = page;
  if (!image) return Promise.resolve();   // bubblor finns bara när det finns en sida
  const job: WordsJob = { texts: list.map(b => b.text), columns: list.map(b => columnLengths(grayArea(image, b.box))) };
  showWork("Slår upp orden");
  return wordsReady = runJob<WordsResult>("ord", job, { step: "slå upp orden" }).then(result => {
    Object.assign(kanji, result.kanji);
    list.forEach((b, i) => { b.words = result.words[i]; b.paused = result.paused[i]; });
  }).catch(e => {
    if (e instanceof Stopped) throw e;
    console.warn(e);
    for (const b of list) b.wordsError = true;
  }).then(() => {
    render();
    showWork("Översätter bubblorna");
    return translateQuickly(list);
  }).then(() => {
    keepText();
    showTranslating();
    render();
  }).catch(() => {});   // stoppades med flit
}

async function translate(b: Bubble) {
  const attempt = b.attempt = {};   // ett nytt försök gör att svaret på det förra inte används
  const isCurrent = () => b.attempt === attempt && bubbles.includes(b);
  const renderIfShown = () => { if (bubbles[current] === b) render(); };   // panelen ska inte röras när en annan bubbla översätts
  b.english = "";
  if (!isJapanese(b.text)) { b.state = "done"; renderIfShown(); return keepText(); }
  b.state = "loading";
  showTranslating();
  renderIfShown();
  await wordsReady;
  if (!translatorReady()) await freeNeighbours();
  if (!isCurrent()) return;
  try {
    const onPartial = (partial: string) => { if (isCurrent() && !b.quick) { b.english = partial; showPartial(b); } };
    const { english, unsure } = await translateBubble(b, isCurrent, onPartial);
    if (!isCurrent()) return;
    Object.assign(b, { english, unsure, state: "done", quick: undefined });
    keepText();
  } catch (e) {
    if (!isCurrent()) return;
    if (!(e instanceof Stopped)) console.warn(e);
    b.state = e instanceof Stopped ? "new" : "error";   // avbrutna översätts nästa gång bubblan väljs
  }
  showTranslating();
  renderIfShown();
}
// Översättningen kommer ett ord i taget. Byt bara ut den texten, så att panelen inte hoppar medan man läser.
function showPartial(b: Bubble) {
  const node = document.querySelector("#sheet .en");
  if (bubbles[current] !== b) return;
  if (node) node.textContent = b.english ?? ""; else render();
}

// Orden behöver minnet, så översättaren stoppas och startas igen efteråt
function redoWords(b: Bubble) {
  stopAhead();
  stopTranslator();
  lookUpWords([b]);
  if (b.state !== "done") translate(b);
  workAhead();
}
async function retryTranslation(b: Bubble) {
  stopAhead();
  await translate(b);
  workAhead();
}
function correct(b: Bubble, text: string) {
  b.text = text;
  b.edited = true;
  b.guessed = false;
  b.state = "new";
  b.quick = undefined;
  drawBubbles();
  redoWords(b);
  keepText();
}

// ---- Panelen ----
function select(i: number) {
  if (!bubbles[i]) return;   // sidan byts just nu
  show(i);
  if (bubbles[i].state !== "new" || reading || workingOnNext) return;
  if (subtitlesOn() && readsAhead() && bubbles[i].quick) return;   // man trycker fort, och förbättringen ska hinna bli klar
  if (readsAhead()) interruptTranslation();   // det användaren väntar på går före. Den avbrutna görs om sedan.
  translate(bubbles[i]);
}
// Markerar bubblan och öppnar panelen
function show(i: number) {
  current = latest = i;
  drawBubbles();
  render();
  $("sheet").scrollTop = 0;
  makeRoom();
}
function closePanel() {
  stopSpeaking();
  current = -1;
  drawBubbles();
  render();
}
watchPanelDrag(closePanel);
// Ger sidan plats att rulla upp ovanför panelen, och flyttar den om den valda bubblan är skymd
function makeRoom() {
  if (isSpread()) return document.body.style.setProperty("--sheet", "0px");   // hela uppslaget syns, och texten ligger på den andra sidan
  document.body.style.setProperty("--sheet", (isBeside() ? 0 : $("sheet").offsetHeight) + "px");
  if (bubbles[current]) scrollToBubble(bubbles[current]);
}
new ResizeObserver(makeRoom).observe($("sheet"));
const isBeside = () => innerWidth >= 900 && !subtitlesOn();   // på bred skärm ligger panelen bredvid sidan, se stil.css
function scrollToBubble({ box }: Bubble) {
  const area = $("page").getBoundingClientRect();
  const top = $("bar").offsetHeight, bottom = (isBeside() ? $("tools") : $("sheet")).offsetTop;
  const bubbleTop = area.top + box.y * area.height, height = box.h * area.height;
  if (bubbleTop >= top + 12 && bubbleTop + height <= bottom - 6) return;   // syns redan
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  scrollTo({ top: scrollY + bubbleTop + height / 2 - (top + bottom) / 2, behavior: calm ? "auto" : "smooth" });
}

let written: Bubble | null = null;   // bubblan vars text man håller på att rätta
function render() {
  const sheet = $("sheet"), b: Bubble | undefined = bubbles[current];
  sheet.hidden = !b;
  showTools();
  if (!b) return sheet.replaceChildren();
  if (subtitlesOn() && !b.editing) {
    const retry = b.state === "error" && !b.quick ? [row(button("Försök igen", () => retryTranslation(b)))] : [];
    return sheet.replaceChildren(...subtitle(b, current, bubbles.length, reading), ...retry);
  }
  if (b.editing && written === b && document.getElementById("edit")) return;   // rör inte texten medan den skrivs
  const scrolled = sheet.scrollTop;
  const rest = el("div", { className: "rest" }, ...wordSection(b));   // visas när panelen är hög
  if (b.edited) rest.append(el("small", { textContent: "Texten är rättad av dig." }));
  const texts = englishFirst() ? [...translation(b), ...original(b)] : [...original(b), ...translation(b)];
  sheet.replaceChildren(grip(closePanel), ...(b.editing ? editor(b) : [...texts, rest]));
  sheet.scrollTop = scrolled;
}
type ButtonProps = Partial<HTMLButtonElement>;
const button = (text: string, onclick: () => void, props: ButtonProps = {}) => el("button", { textContent: text, onclick, ...props });
const row = (...children: (Node | string)[]) => el("div", { className: "row" }, ...children);

function original(b: Bubble) {
  const warning = el("div", { className: "warning" }, el("span", { textContent: "Osäker läsning. Jämför med bilden." }));
  if (!reading) warning.append(button("Rätta", startEditing, { ariaLabel: "Rätta texten" }));
  return [...(b.guessed ? [warning] : []), el("div", { className: "line" },
    el("p", { lang: "ja", className: "jp" }, ...(b.words ? sentence(b.words, kanji) : [b.text])),
    listenButton(b.text, "Lyssna på hela repliken"))];
}
function translation(b: Bubble) {
  const english = (text: string) => el("p", { lang: "en", className: "en", textContent: text });
  if (!isJapanese(b.text)) return [el("p", { textContent: "Den här texten är redan på engelska." })];
  if (b.state === "done") {
    const out = [el("small", { textContent: "Ungefär på engelska" }), english(b.english || "Översättningen blev tom.")];
    if (b.unsure) out.push(el("p", { className: "from", textContent: "Översättaren klarade inte hela repliken. Lita hellre på orden." }));
    return out;
  }
  const quick = b.quick ? [el("small", { textContent: "Ungefär på engelska" + (b.state === "error" ? "" : " · Förbättras …") }), english(b.quick)] : [];
  if (b.state === "error") {
    const text = b.quick ? "Översättningen kunde inte förbättras." : "Översättningen misslyckades. Försök igen.";
    return [...quick, el("p", { textContent: text + calmerHint() }), row(button("Försök igen", () => retryTranslation(b)))];
  }
  if (b.quick) return quick;
  if (reading) return [el("p", { textContent: "Orden och översättningen kommer när hela sidan är läst." })];
  const status = el("p", { textContent: b.state === "new" || translatorReady() ? "Översätter …" : "Startar översättaren …" });
  return b.english ? [english(b.english), status] : [status];
}
function wordSection(b: Bubble) {
  if (reading || !isJapanese(b.text)) return [];
  if (b.wordsError) return [el("p", { textContent: "Orden kunde inte slås upp." }), row(button("Försök igen", () => redoWords(b)))];
  if (!b.words) return [el("p", { textContent: "Slår upp orden …" })];
  b.wordsNode ??= wordList(b.words, kanji, (wrong, right) => correct(b, b.text.replaceAll(wrong, right)));   // sparas, så att det man har fällt ut förblir öppet
  return [b.wordsNode, legend()];
}
function startEditing() {
  if (!bubbles[current]) return;
  bubbles[current].editing = true;
  render();
  $("edit").focus();
}
function editor(b: Bubble) {
  const box = el("textarea", { id: "edit", lang: "ja", rows: 3, value: b.text, ariaLabel: "Rätta den japanska texten" });
  written = b;
  const close = () => { b.editing = false; written = null; };
  const save = () => {
    const text = box.value.trim();
    if (!text) return box.focus();
    close();
    if (text === b.text) render(); else correct(b, text);
  };
  return [box, row(button("Spara och översätt", save, { className: "main" }), button("Ångra", () => { close(); render(); }))];
}

start();
