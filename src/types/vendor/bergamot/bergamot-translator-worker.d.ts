// De delar av Bergamot som appen använder
export interface Memory { getByteArrayView(): { set(bytes: Uint8Array): void } }
export interface List<Item> { push_back(item: Item): void }
export interface Bergamot {
  AlignedMemory: new (size: number, alignment: number) => Memory;
  AlignedMemoryList: new () => List<Memory>;
  VectorString: new () => List<string>;
  VectorResponseOptions: new () => List<{ alignment: boolean; html: boolean; qualityScores: boolean }>;
  TranslationModel: new (config: string, model: Memory, shortlist: Memory, vocabularies: List<Memory>, quality: null) => object;
  BlockingService: new (options: { cacheSize: number }) => {
    translate(model: object, texts: List<string>, options: object): { get(i: number): { getTranslatedText(): string } };
  };
}
export default function createBergamot(options: { wasmBinary: Uint8Array }): Promise<Bergamot>;
