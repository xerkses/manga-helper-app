import type { Part, Word } from "../types/types.ts";

// En replik består av ord och skiljetecken. Bara orden har en förklaring.
export const isWord = (part: Part): part is Word => "text" in part;
