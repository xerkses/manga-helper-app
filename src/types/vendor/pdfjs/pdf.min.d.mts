// De delar av PDF.js som appen använder
export const GlobalWorkerOptions: { workerSrc: string };
export class PDFDataRangeTransport {
  constructor(length: number, initialData: null);
  requestDataRange(begin: number, end: number): void;
  onDataRange(begin: number, data: Uint8Array): void;
}
export interface Viewport { width: number; height: number }
export interface PdfPage {
  getViewport(options: { scale: number }): Viewport;
  render(options: { canvas: HTMLCanvasElement; viewport: Viewport }): { promise: Promise<void> };
}
export interface PdfDocument { numPages: number; getPage(number: number): Promise<PdfPage> }
export interface LoadingTask { promise: Promise<PdfDocument>; destroy(): Promise<void> }
export function getDocument(options: object): LoadingTask;
