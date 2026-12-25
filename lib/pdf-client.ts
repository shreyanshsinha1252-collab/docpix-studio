import { isBrowser } from "./browser-utils";

export type PdfJsModule = typeof import("pdfjs-dist");
export type PdfDocumentProxy = import("pdfjs-dist").PDFDocumentProxy;

let cachedPdfJs: PdfJsModule | null = null;

/**
 * Loads pdfjs-dist exclusively in the browser and points GlobalWorkerOptions.workerSrc
 * at the same-origin worker file copied into /public/pdf.worker.min.mjs.
 */
export async function getPdfJs(): Promise<PdfJsModule> {
  if (!isBrowser()) {
    throw new Error("pdfjs-dist can only be loaded in the browser.");
  }
  if (!cachedPdfJs) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    cachedPdfJs = pdfjs;
  }
  return cachedPdfJs;
}

export async function openPdfJsDocument(data: ArrayBuffer | Uint8Array): Promise<PdfDocumentProxy> {
  const pdfjs = await getPdfJs();
  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data);
  const loadingTask = pdfjs.getDocument({ data: bytes });
  return loadingTask.promise;
}

export interface RenderedPdfPage {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
}

export async function renderPdfPageToDataUrl(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number,
  options?: {
    scale?: number;
    maxWidth?: number;
    mimeType?: "image/png" | "image/jpeg";
    quality?: number;
    background?: string;
  }
): Promise<RenderedPdfPage> {
  if (!isBrowser()) {
    throw new Error("PDF page rendering requires a browser canvas.");
  }

  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  let scale = options?.scale ?? 1.5;
  if (options?.maxWidth && baseViewport.width > 0) {
    scale = options.maxWidth / baseViewport.width;
  }

  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas context.");
  }

  if (options?.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  await page.render({
    canvasContext: ctx,
    viewport,
  }).promise;

  const mimeType = options?.mimeType ?? "image/png";
  const dataUrl =
    mimeType === "image/jpeg"
      ? canvas.toDataURL("image/jpeg", options?.quality ?? 0.9)
      : canvas.toDataURL("image/png");

  return {
    pageNumber,
    width: canvas.width,
    height: canvas.height,
    dataUrl,
  };
}
