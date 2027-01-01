// Hur många av processorns kärnor modellerna får använda. Användaren väljer, och appen ändrar det aldrig själv.
const START_LIMIT = 20000;   // så många millisekunder får kärnorna på sig att starta, annars kan appen vänta för evigt

// Fler än två kärnor gav ingen vinst på iPhone
export const SPEEDS: Record<string, { name: string; cores: number }> = {
  lugn: { name: "Lugn", cores: 1 },
  snabb: { name: "Snabb", cores: 2 },
};
export function chosenSpeed() {
  let id = null;
  try { id = localStorage.getItem("fart"); } catch {}
  return id && id in SPEEDS ? id : "lugn";
}
export function chooseSpeed(id: string) {
  try { localStorage.setItem("fart", id); } catch {}
}

// Webbläsaren tillåter flera kärnor bara när sw.ts har lagt till sina svarshuvuden, alltså från andra gången appen öppnas
export const canUseCores = self.crossOriginIsolated;
export const coreCount = () => canUseCores ? SPEEDS[chosenSpeed()].cores : 1;
// Läggs till när något har gått fel
export const calmerHint = () => coreCount() > 1 ? " Händer det igen kan du välja läget Lugn under Inställningar." : "";

// Ställer in modellernas motor i en arbetare
export function setCores(engine: { numThreads: number; initTimeout: number }, count: number) {
  engine.numThreads = count;
  engine.initTimeout = count > 1 ? START_LIMIT : 0;
}
