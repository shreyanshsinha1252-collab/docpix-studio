"use client";

import { useState } from "react";
import { Archive, Download, RefreshCw } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBlob, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { openPdfJsDocument, renderPdfPageToDataUrl, type RenderedPdfPage } from "@/lib/pdf-client";

type ExportImageMime = "image/png" | "image/jpeg";

export function PdfToImagesTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState<RenderedPdfPage[]>([]);

  const [format, setFormat] = useState<ExportImageMime>("image/png");
  const [dpi, setDpi] = useState<number>(150);
  const [jpgQuality, setJpgQuality] = useState<number>(90);

  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const renderAllPages = async (
    bytes: Uint8Array,
    targetFormat: ExportImageMime,
    targetDpi: number,
    targetQuality: number
  ) => {
    if (!isBrowser()) return;
    setIsRendering(true);
    setErrorMessage(null);
    setPages([]);

    try {
      const pdfJsDoc = await openPdfJsDocument(bytes);
      const scale = targetDpi / 72;
      const renderedList: RenderedPdfPage[] = [];

      for (let p = 1; p <= pdfJsDoc.numPages; p += 1) {
        setProgressText(`Rendering page ${p} of ${pdfJsDoc.numPages}...`);
        const rendered = await renderPdfPageToDataUrl(pdfJsDoc, p, {
          scale,
          mimeType: targetFormat,
          quality: targetQuality / 100,
          background: "#FFFFFF",
        });
        renderedList.push(rendered);
      }

      await pdfJsDoc.destroy();
      setPages(renderedList);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to render PDF pages.");
    } finally {
      setIsRendering(false);
      setProgressText("");
    }
  };

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    const bytes = new Uint8Array(await file.arrayBuffer());
    setPdfFile(file);
    setPdfBytes(bytes);
    await renderAllPages(bytes, format, dpi, jpgQuality);
  };

  const ext = format === "image/png" ? "png" : "jpg";

  const downloadSinglePage = async (page: RenderedPdfPage) => {
    if (!pdfFile) return;
    const res = await fetch(page.dataUrl);
    const blob = await res.blob();
    downloadBlob(
      blob,
      `${stripExtension(pdfFile.name)}-page-${String(page.pageNumber).padStart(3, "0")}.${ext}`
    );
  };

  const downloadAllZip = async () => {
    if (!isBrowser() || !pdfFile || pages.length === 0) return;
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const base = stripExtension(pdfFile.name);

    for (const page of pages) {
      const res = await fetch(page.dataUrl);
      const blob = await res.blob();
      zip.file(`${base}-page-${String(page.pageNumber).padStart(3, "0")}.${ext}`, blob);
    }

    const zipBlob = await zip.generateAsync({ type: "blob" });
    downloadBlob(zipBlob, `${base}-${ext}-pages.zip`);
  };

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to convert pages into PNG or JPG"
          subtitle="Powered by pdf.js in your browser at 72, 150, 220, or 300 DPI."
        />
      ) : (
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card">
            <div>
              <p className="text-sm font-bold text-studio-ink">{pdfFile.name}</p>
              <p className="font-mono text-xs text-studio-muted">
                {pages.length} rendered page(s) • {formatBytes(pdfFile.size)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-xl border border-studio-border bg-studio-bg p-1">
                {(["image/png", "image/jpeg"] as ExportImageMime[]).map((mime) => (
                  <button
                    key={mime}
                    type="button"
                    onClick={() => setFormat(mime)}
                    className={[
                      "rounded-lg px-3 py-1 text-xs font-bold",
                      format === mime
                        ? "bg-studio-surface text-teal-800 shadow-sm dark:text-teal-300"
                        : "text-studio-muted hover:text-studio-ink",
                    ].join(" ")}
                  >
                    {mime === "image/png" ? "PNG" : "JPG"}
                  </button>
                ))}
              </div>

              <select
                aria-label="Export DPI"
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
                className="rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink"
              >
                <option value={72}>72 DPI (Screen)</option>
                <option value={150}>150 DPI (Standard)</option>
                <option value={220}>220 DPI (Crisp)</option>
                <option value={300}>300 DPI (Print)</option>
              </select>

              {format === "image/jpeg" && (
                <label className="flex items-center gap-1.5 text-xs font-semibold text-studio-muted">
                  Q:{jpgQuality}%
                  <input
                    type="range"
                    min={40}
                    max={100}
                    value={jpgQuality}
                    onChange={(e) => setJpgQuality(Number(e.target.value))}
                    className="w-20 accent-teal-600"
                  />
                </label>
              )}

              <button
                type="button"
                disabled={isRendering || !pdfBytes}
                onClick={() => {
                  if (pdfBytes) void renderAllPages(pdfBytes, format, dpi, jpgQuality);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRendering ? "animate-spin" : ""}`} />
                Re-render
              </button>

              <label className="cursor-pointer rounded-xl border border-studio-border px-3 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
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

              <button
                type="button"
                disabled={pages.length === 0 || isRendering}
                onClick={() => void downloadAllZip()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
              >
                <Archive className="h-3.5 w-3.5" />
                Download All ZIP
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {isRendering ? (
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-12 text-center text-sm font-medium text-studio-muted">
              {progressText || "Rendering PDF pages..."}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {pages.map((page) => (
                <div
                  key={page.pageNumber}
                  className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card"
                >
                  <div className="flex items-center justify-between border-b border-studio-border px-4 py-2.5">
                    <span className="font-mono text-xs font-bold text-studio-ink">
                      Page {page.pageNumber} ({page.width}×{page.height})
                    </span>
                    <button
                      type="button"
                      onClick={() => void downloadSinglePage(page)}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-900/50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      .{ext}
                    </button>
                  </div>
                  <div className="bg-studio-bg p-4">
                    <img
                      src={page.dataUrl}
                      alt={`Rendered PDF page ${page.pageNumber}`}
                      className="mx-auto max-h-[340px] w-auto rounded border border-studio-border bg-white object-contain shadow-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
