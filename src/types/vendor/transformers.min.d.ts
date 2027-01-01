// De delar av Transformers.js som appen använder
export const env: {
  allowLocalModels: boolean;
  useBrowserCache: boolean;
  useCustomCache: boolean;
  useWasmCache: boolean;
  customCache: { match(url: unknown): Promise<Response | undefined>; put(): Promise<void> };
  fetch: () => Promise<Response>;
  backends: { onnx: { wasm: { wasmPaths: { mjs: string; wasm: string }; numThreads: number; initTimeout: number } } };
};
export interface ChatMessage { role: string; content: string }
export interface TextGenerator {
  (chat: ChatMessage[], options: object): Promise<{ generated_text: ChatMessage[] }[]>;
  tokenizer: object;
  model: { forward(input: object): Promise<object> };
}
export class InterruptableStoppingCriteria { interrupt(): void }
export function pipeline(task: "text-generation", model: string, options: object): Promise<TextGenerator>;
export class TextStreamer {
  constructor(tokenizer: object, options: { skip_prompt: boolean; skip_special_tokens: boolean; callback_function: (part: string) => void });
}
