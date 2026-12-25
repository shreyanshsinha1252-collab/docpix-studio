"use client";

import { useState } from "react";
import { Download, FileText, Info, Server } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBlob, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { convertPdfToDocx, type PdfToDocxMode } from "@/lib/office/pdf-to-docx";
import {
  convertViaServerApi,
  hasExternalWorkerConfigured,
  MAX_DOCUMENT_BYTES,
  validateDocumentFile,
} from "@/lib/office/worker-client";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

export function PdfToWordTool() {
  const workerAvailable = hasExternalWorkerConfigured();

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [firstPageThumb, setFirstPageThumb] = useState<string | null>(null);

  const [mode, setMode] = useState<PdfToDocxMode>("editable");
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
    setFirstPageThumb(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdfDoc = await openPdfJsDocument(bytes);
      const count = pdfDoc.numPages;
      const thumb = await renderPdfPageToDataUrl(pdfDoc, 1, {
        maxWidth: 420,
        mimeType: "image/jpeg",
        quality: 0.85,
        background: "#FFFFFF",
      });
      await pdfDoc.destroy();

      setPdfFile(file);
      setPdfBytes(bytes);
      setPageCount(count);
      setFirstPageThumb(thumb.dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not read PDF file.");
    }
  };

  const handleConvertClient = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    setIsConverting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setProgressText("Initializing Word converter...");

    try {
      const result = await convertPdfToDocx(pdfBytes, mode, (msg) => setProgressText(msg));
      const outName = `${stripExtension(pdfFile.name)}.docx`;
      downloadBlob(result.blob, outName);

      const fallbackNote =
        result.scannedFallbackPages > 0
          ? ` (${result.scannedFallbackPages} scanned page(s) embedded as crisp images.)`
          : "";
      setStatusMessage(
        `Converted ${result.pageCount} page(s) to ${outName} (${formatBytes(result.blob.size)}).${fallbackNote}`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to convert PDF to Word.");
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
      const blob = await convertViaServerApi(pdfFile, "docx");
      const outName = `${stripExtension(pdfFile.name)}.docx`;
      downloadBlob(blob, outName);
      setStatusMessage(`Converted via server worker: ${outName} (${formatBytes(blob.size)}).`);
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
          title="Drop a PDF file to convert to Word (.docx)"
          subtitle="Extracts headings, styled text, and tables in your browser, with automatic image fallback for scanned pages (max 50 MB)."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pdfFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {pageCount} {pageCount === 1 ? "page" : "pages"} • {formatBytes(pdfFile.size)}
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
              <span className="block text-xs font-semibold text-studio-ink">Conversion Mode</span>

              <button
                type="button"
                onClick={() => setMode("editable")}
                className={[
                  "w-full rounded-xl border p-3.5 text-left transition",
                  mode === "editable"
                    ? "border-blue-600 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/50"
                    : "border-studio-border bg-studio-surface hover:border-slate-400 dark:hover:border-slate-600",
                ].join(" ")}
              >
                <p className="text-xs font-bold text-studio-ink">
                  Editable Document (Headings, Text &amp; Tables)
                </p>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Extracts headings, bold/italic formatting, and multi-column tables into editable
                  Word blocks. Automatically embeds page images for scanned pages.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode("visual")}
                className={[
                  "w-full rounded-xl border p-3.5 text-left transition",
                  mode === "visual"
                    ? "border-blue-600 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/50"
                    : "border-studio-border bg-studio-surface hover:border-slate-400 dark:hover:border-slate-600",
                ].join(" ")}
              >
                <p className="text-xs font-bold text-studio-ink">
                  Exact Visual Layout (High-DPI Page Snapshots)
                </p>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Preserves complex graphics, forms, and multi-column layouts 1:1 inside Word pages.
                </p>
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isConverting}
                onClick={() => void handleConvertClient()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {isConverting ? progressText || "Converting..." : "Convert to Word (.docx)"}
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
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <p>
                Runs 100% in your browser via <code className="font-mono">pdf.js</code> and{" "}
                <code className="font-mono">docx</code>. No file leaves your device unless you use
                an optional configured worker.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                Source PDF Preview (Page 1 of {pageCount})
              </span>
              <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex min-h-[340px] items-center justify-center rounded-xl bg-studio-bg p-6">
              {firstPageThumb ? (
                <img
                  src={firstPageThumb}
                  alt="PDF Page 1 preview"
                  className="max-h-[460px] w-auto rounded border border-studio-border bg-white object-contain shadow-sm"
                />
              ) : (
                <p className="text-xs text-studio-muted">Rendering preview...</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
