// Kameran för fysiska böcker. En ram visar vilken boksida som kommer med på bilden.
import { findPageIn } from "../services/fysiskbok.ts";
import type { Point } from "../layout/boksida.ts";
import { $, el } from "../utils/dom.ts";

export const cameraIsOpen = () => $<HTMLDialogElement>("camera").open;

export interface Photo { image: HTMLCanvasElement; isSpread: boolean }   // isSpread är sant när bilden visar två sidor

// Ger fotot, eller null om man stänger utan att fota. Kastar ett fel om kameran inte går att använda.
export async function takePhoto(): Promise<Photo | null> {
  showSpreadChoice();
  const dialog = $<HTMLDialogElement>("camera"), video = $<HTMLVideoElement>("viewfinder"), shutter = $<HTMLButtonElement>("shutter");
  let stream: MediaStream | null = null, timer = 0, photo: HTMLCanvasElement | null = null;
  shutter.disabled = true;
  showFrame("");
  $("camerahint").textContent = "Startar kameran …";
  dialog.returnValue = "";
  dialog.showModal();
  const closed = new Promise<void>(done => { dialog.onclose = () => done(); });
  const closeIfHidden = () => { if (document.hidden) dialog.close(); };   // kameran stannar när appen hamnar i bakgrunden
  document.addEventListener("visibilitychange", closeIfHidden);
  try {
    // Så stor bild som möjligt, för ett helt uppslag ska gå att läsa
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 3840 }, height: { ideal: 2160 } } });
    if (!dialog.open) return null;
    video.srcObject = stream;
    await video.play();
    shutter.disabled = false;
    shutter.onclick = () => { photo = frameOf(video); dialog.close(); };
    timer = setInterval(() => {
      const { videoWidth: w, videoHeight: h } = video, corners = findPageIn(video, w, h);
      $("overlay").setAttribute("viewBox", `0 0 ${w} ${h}`);
      showFrame(corners ? corners.map(({ x, y }) => `${x * w},${y * h}`).join(" ") : "");
      $("camerahint").textContent = corners ? isCutOff(corners) ? "Hela boken syns inte. Håll kameran längre bort." : "Boken syns. Håll stilla och ta bilden." : "Håll kameran över en sida eller ett helt uppslag, med lite av underlaget synligt runtom. Underlaget bör ha en annan färg än boken.";
    }, 250);
    await closed;
    return photo && { image: photo, isSpread: $<HTMLInputElement>("spread").checked };
  } catch (e) {
    if (!dialog.open) return null;   // man hann stänga
    throw e;
  } finally {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", closeIfHidden);
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    if (dialog.open) dialog.close();
  }
}
// Valet mellan en sida och ett uppslag minns appen till nästa gång
function showSpreadChoice() {
  const one = $<HTMLInputElement>("onepage"), spread = $<HTMLInputElement>("spread");
  let wasSpread = false;
  try { wasSpread = localStorage.getItem("uppslag") === "ja"; } catch {}
  (wasSpread ? spread : one).checked = true;
  one.onchange = spread.onchange = () => { try { localStorage.setItem("uppslag", spread.checked ? "ja" : "nej"); } catch {} };
}
// Ligger ett hörn vid bildens kant fortsätter boken troligen utanför
const isCutOff = (corners: Point[]) => corners.some(({ x, y }) => Math.min(x, y, 1 - x, 1 - y) < .01);
const showFrame = (points: string) => $("pageframe").setAttribute("points", points);
function frameOf(video: HTMLVideoElement) {
  const canvas = el("canvas", { width: video.videoWidth, height: video.videoHeight });
  canvas.getContext("2d")!.drawImage(video, 0, 0);
  return canvas;
}
