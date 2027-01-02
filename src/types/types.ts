// Datat som skickas mellan appens delar

// Ett område på sidan. Oftast som andelar av sidan, från 0 till 1.
export interface Box { x: number; y: number; w: number; h: number }
export interface GrayImage { gray: Uint8Array; w: number; h: number }

// ---- Ord ----
export type Ruby = [text: string, reading: string];
export interface Meaning { text: string; tags: string[]; sv?: boolean }   // sv: förklaringen är på svenska
export type Ending = [text: string, meaning: string, base: string];

// Skiljetecken och annat som inte är ett japanskt ord
export interface Mark {
  ruby: Ruby[];
  newLine?: boolean;   // börjar en ny spalt i boken
}
export interface Word extends Mark {
  text: string;
  kind: string;
  reading: string;
  base: string;          // grundformen, om ordet är böjt
  baseReading: string;
  meanings: Meaning[];
  endings: Ending[];
  kanji: string[];
  maybe?: { text: string; meaning: string };   // vanligt ord som liknar det här, om det kan vara felläst
  hasWa: boolean;        // innehåller は som låter wa
}
export type Part = Word | Mark;

export interface Kanji { meaning: string; on: string; kun: string }
export type KanjiMap = Record<string, Kanji>;

// ---- Bubblor ----
export interface ReadBubble { text: string; box: Box; guessed?: boolean }   // guessed: läsmodellen var osäker på texten
export interface SavedBubble extends ReadBubble {
  state: "new" | "loading" | "done" | "error";   // hur långt översättningen har kommit
  edited?: boolean;          // rättad av användaren
  words?: Part[] | null;
  paused?: string | null;    // texten med pauser, som översättaren får
  quick?: string;            // den snabba översättningen, som visas tills den noggranna är klar
  english?: string;
  unsure?: boolean;          // översättaren klarade inte hela repliken
}
export interface Bubble extends SavedBubble {
  attempt?: object;          // byts vid varje nytt försök att översätta
  editing?: boolean;
  wordsError?: boolean;
  wordsNode?: HTMLElement | null;
}

// ---- Bokhyllan ----
export interface Book {
  id: string;
  name: string;
  size: number;
  cover: string;
  number: number;   // sidan man är på
  pages: number;
  opened: number;
  coverAlone?: boolean;   // om omslaget står ensamt när två sidor visas. Saknas det gör det det.
  photos?: number[];   // bara för fotade böcker: sidornas nycklar i databasen, i sidordning
}
export interface SavedText { bubbles: SavedBubble[]; kanji: KanjiMap; attempt?: number; wordsVersion: number; readVersion?: number }

// ---- Arbetarnas uppdrag och svar ----
export interface ReadJob { bitmap: ImageBitmap; attempt: number; cores: number }
export interface ReadResult { done: true; notJapanese: boolean }   // notJapanese: sidan verkar vara på till exempel engelska
export interface WordsJob { texts: string[]; columns: number[][] }   // columns är spalternas längder för varje replik
export interface WordsResult { words: Part[][]; kanji: KanjiMap; paused: string[] }
export interface QuickJob { texts: string[] }
export interface QuickResult { english: string[] }
export interface TranslateJob { id?: number; text?: string; cores?: number; interrupt?: boolean }   // cores skickas först, utan text, för att starta
export interface TranslateResult { id: number; loaded?: boolean; partial?: string; english?: string; error?: string }
