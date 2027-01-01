// De delar av Kuromoji som appen använder. Biblioteket lägger sig i den globala variabeln kuromoji.
export interface Token {
  surface_form: string;       // som det står i texten
  basic_form: string;         // grundformen, eller "*"
  reading?: string;           // hur det skrivs med katakana
  pronunciation?: string;     // hur det låter
  pos: string;                // ordklass
  pos_detail_1: string;
  pos_detail_2?: string;
  conjugated_type?: string;
  conjugated_form: string;
}
export interface Tokenizer { tokenize(text: string): Token[] }
declare global {
  const kuromoji: {
    builder(options: { dicPath: string }): { build(done: (error: Error | null, tokenizer: Tokenizer) => void): void };
  };
}
