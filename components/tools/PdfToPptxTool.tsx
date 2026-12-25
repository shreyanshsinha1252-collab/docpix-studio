"use client";

import { useState } from "react";
import { Download, Info, Presentation, Server } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBlob, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { convertPdfToPptx, type PdfToPptxMode } from "@/lib/office/pdf-to-pptx";
import {
  convertViaServerApi,
  hasExternalWorkerConfigured,
  MAX_DOCUMENT_BYTES,
  validateDocumentFile,
} from "@/lib/office/worker-client";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

export function PdfToPptxTool() {
  const workerAvailable = hasExternalWorkerConfigured();

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [slideThumbs, setSlideThumbs] = useState<{ page: number; url: string }[]>([]);
  const [totalPages, setTotalPages] = useState<number>(0);

  const [mode, setMode] = useState<PdfToPptxMode>("visual");
  const [isConverting, setIsConverting] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    const validationError = validateDocumentFile(file, ["pdf"], MAX_DOCUMENT_BYTES);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setSlideThumbs([]);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdfDoc = await openPdfJsDocument(bytes);
      const count = pdfDoc.numPages;
      const limit = Math.min(count, 12);
      const thumbs: { page: number; url: string }[] = [];

      for (let p = 1; p <= limit; p += 1) {
        const rendered = await renderPdfPageToDataUrl(pdfDoc, p, {
          maxWidth: 260,
          mimeType: "image/jpeg",
          quality: 0.8,
          background: "#FFFFFF",
        });
        thumbs.push({ page: p, url: rendered.dataUrl });
      }
      await pdfDoc.destroy();

      setPdfFile(file);
      setPdfBytes(bytes);
      setTotalPages(count);
      setSlideThumbs(thumbs);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not read PDF file.");
    }
  };

  const handleConvertClient = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    setIsConverting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setProgressText("Building PowerPoint slides...");

    try {
      const result = await convertPdfToPptx(pdfBytes, mode, (msg) => setProgressText(msg));
      const outName = `${stripExtension(pdfFile.name)}.pptx`;
      downloadBlob(result.blob, outName);

      const fallbackNote =
        result.scannedFallbackSlides > 0
          ? ` (${result.scannedFallbackSlides} scanned slide(s) placed as images.)`
          : "";
      setStatusMessage(
        `Exported ${result.slideCount} slide(s) to ${outName} (${formatBytes(result.blob.size)}).${fallbackNote}`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to convert PDF to PowerPoint."
      );
    } finally {
      setIsConverting(false);
      setProgressText("");
    }
  };

  const handleConvertWorker = async () => {
    if (!pdfFile) return;
    setIsConverting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setProgressText("Converting via LibreOffice worker...");

    try {
      const blob = await convertViaServerApi(pdfFile, "pptx");
      const outName = `${stripExtension(pdfFile.name)}.pptx`;
      downloadBlob(blob, outName);
      setStatusMessage(`Converted via worker: ${outName} (${formatBytes(blob.size)}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Worker conversion failed.");
    } finally {
      setIsConverting(false);
      setProgressText("");
    }
  };

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to convert to PowerPoint (.pptx)"
          subtitle="Creates PowerPoint slides matching your PDF aspect ratio with speaker notes or editable text boxes & tables (max 50 MB)."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pdfFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {totalPages} {totalPages === 1 ? "slide" : "slides"} • {formatBytes(pdfFile.size)}
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                Change PDF
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    if (e.target.files) void handleFileSelected(Array.from(e.target.files));
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="space-y-2.5">
              <span className="block text-xs font-semibold text-studio-ink">Slide Output Mode</span>

              <button
                type="button"
                onClick={() => setMode("visual")}
                className={[
                  "w-full rounded-xl border p-3.5 text-left transition",
                  mode === "visual"
                    ? "border-orange-500 bg-orange-50 dark:border-orange-500 dark:bg-orange-950/50"
                    : "border-studio-border bg-studio-surface hover:border-slate-400 dark:hover:border-slate-600",
                ].join(" ")}
              >
                <p className="text-xs font-bold text-studio-ink">
                  Visual Slide Fidelity + Speaker Notes
                </p>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Preserves exact charts, gradients, and layout per slide while saving extracted PDF
                  text into slide speaker notes.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode("editable")}
                className={[
                  "w-full rounded-xl border p-3.5 text-left transition",
                  mode === "editable"
                    ? "border-orange-500 bg-orange-50 dark:border-orange-500 dark:bg-orange-950/50"
                    : "border-studio-border bg-studio-surface hover:border-slate-400 dark:hover:border-slate-600",
                ].join(" ")}
              >
                <p className="text-xs font-bold text-studio-ink">
                  Editable Text Boxes &amp; Native Tables
                </p>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Rebuilds paragraphs as editable PowerPoint text frames and converts aligned columns
                  into PowerPoint tables.
                </p>
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isConverting}
                onClick={() => void handleConvertClient()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-orange-700 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {isConverting ? progressText || "Generating..." : "Convert to PowerPoint (.pptx)"}
              </button>

              {workerAvailable && (
                <button
                  type="button"
                  disabled={isConverting}
                  onClick={() => void handleConvertWorker()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-4 py-2.5 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
                >
                  <Server className="h-3.5 w-3.5" />
                  Use LibreOffice Server Fallback (/api/convert)
                </button>
              )}
            </div>

            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {errorMessage}
              </div>
            )}
            {statusMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                {statusMessage}
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
              <p>
                Built locally in your browser with <code className="font-mono">pptxgenjs</code> and{" "}
                <code className="font-mono">pdf.js</code>.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                Slides Preview ({Math.min(12, totalPages)} of {totalPages})
              </span>
              <Presentation className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {slideThumbs.map((item) => (
                <div
                  key={item.page}
                  className="overflow-hidden rounded-xl border border-studio-border bg-studio-bg p-2"
                >
                  <img
                    src={item.url}
                    alt={`Slide ${item.page}`}
                    className="aspect-video w-full rounded border border-studio-border bg-white object-contain"
                  />
                  <p className="mt-1.5 text-center font-mono text-[11px] font-semibold text-studio-muted">
                    Slide {item.page}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
