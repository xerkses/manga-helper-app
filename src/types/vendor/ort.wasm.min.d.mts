// De delar av ONNX Runtime Web som appen använder
export const env: { wasm: { wasmPaths: string; numThreads: number; initTimeout: number } };
export class Tensor<Data = Float32Array> {
  constructor(type: "float32", data: Float32Array, dims: number[]);
  constructor(type: "int64", data: BigInt64Array, dims: number[]);
  readonly data: Data;
  readonly dims: number[];
}
export class InferenceSession {
  static create(model: Uint8Array, options: object): Promise<InferenceSession>;
  run(input: Record<string, Tensor>): Promise<Record<string, Tensor>>;
  release(): Promise<void>;
}
