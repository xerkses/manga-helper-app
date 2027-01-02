// Håller sidan man är på och sidorna bredvid färdigritade, så att det går att bläddra utan att vänta
import { pageCount, photoOf } from "./fysiskbok.ts";
import { loadPdfPage, loadPhoto, type PageImage } from "./sida.ts";

const prepared = new Map<number, Promise<PageImage>>();   // från sidnummer till sidan
let latest: object | null = null;   // byts när förberedelsen ska avbrytas

// file är null för en fysisk bok
export function getPage(file: File | null, number: number) {
  const page = prepared.get(number) ?? (file ? loadPdfPage(file, number) : loadPaperPage(number));
  prepared.set(number, page);
  return page;
}

async function loadPaperPage(number: number): Promise<PageImage> {
  const canvas = await loadPhoto(photoOf(number));
  return { canvas, get pages() { return pageCount(); } };   // boken växer medan man läser
}

// Ritar nästa och förra sidan i bakgrunden, en i taget. onReady får sidnumret och bilden.
export async function prepareAround(file: File | null, number: number, pages: number, onReady: (number: number, canvas: HTMLCanvasElement) => void) {
  keepOnly([number - 1, number, number + 1]);
  const mine = latest = {};
  for (const beside of [number + 1, number - 1]) {
    if (beside < 1 || beside > pages) continue;
    try {
      const { canvas } = await getPage(file, beside);
      if (latest !== mine) return;
      onReady(beside, canvas);
    } catch (e) {
      if (latest !== mine) return;
      console.warn(e);
      prepared.delete(beside);   // försök igen när man bläddrar dit
    }
  }
}

// Släpper alla andra sidor. Löftet är klart när deras minne är fritt.
export function keepOnly(numbers: number[]) {
  latest = null;
  const dropped = [...prepared].filter(([number]) => !numbers.includes(number));
  return Promise.all(dropped.map(([number, loading]) => {
    prepared.delete(number);
    return loading.then(({ canvas }) => { canvas.width = canvas.height = 0; }, () => {});
  }));
}
