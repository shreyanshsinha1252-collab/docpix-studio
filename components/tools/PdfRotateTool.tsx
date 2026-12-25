"use client";

import { useState } from "react";
import { Download, RotateCcw, RotateCw } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBytes, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

interface PageItem {
  pageNumber: number;
  addedRotation: number; // 0, 90, 180, 270
  thumbUrl: string | null;
}

export function PdfRotateTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();

      const initialPages: PageItem[] = Array.from({ length: count }, (_, idx) => ({
        pageNumber: idx + 1,
        addedRotation: 0,
        thumbUrl: null,
      }));
      setPdfFile(file);
      setPdfBytes(bytes);
      setPages(initialPages);

      const pdfJsDoc = await openPdfJsDocument(bytes);
      const maxThumbs = Math.min(count, 48);
      for (let p = 1; p <= maxThumbs; p += 1) {
        const res = await renderPdfPageToDataUrl(pdfJsDoc, p, {
          maxWidth: 200,
          mimeType: "image/jpeg",
          quality: 0.78,
          background: "#FFFFFF",
        });
        setPages((prev) =>
          prev.map((item) =>
            item.pageNumber === p ? { ...item, thumbUrl: res.dataUrl } : item
          )
        );
      }
      await pdfJsDoc.destroy();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load PDF.");
    } finally {
      setIsLoading(false);
    }
  };

  const rotateAll = (delta: number) => {
    setPages((prev) =>
      prev.map((p) => ({
        ...p,
        addedRotation: (p.addedRotation + delta + 360) % 360,
      }))
    );
  };

  const rotateSingle = (pageNumber: number, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.pageNumber === pageNumber
          ? { ...p, addedRotation: (p.addedRotation + delta + 360) % 360 }
          : p
      )
    );
  };

  const handleSave = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const { PDFDocument, degrees } = await import("pdf-lib");
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const pdfPages = doc.getPages();

      for (let i = 0; i < pdfPages.length; i += 1) {
        const added = pages[i]?.addedRotation ?? 0;
        if (added !== 0) {
          const current = pdfPages[i].getRotation().angle;
          pdfPages[i].setRotation(degrees((current + added) % 360));
        }
      }

      const outBytes = await doc.save({ useObjectStreams: true });
      downloadBytes(outBytes, `${stripExtension(pdfFile.name)}-rotated.pdf`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save rotated PDF.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to rotate pages"
          subtitle="Rotate all pages together or adjust individual pages by 90°, 180°, or 270°."
        />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card">
            <div>
              <p className="text-sm font-bold text-studio-ink">{pdfFile.name}</p>
              <p className="font-mono text-xs text-studio-muted">
                {pages.length} pages • {formatBytes(pdfFile.size)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => rotateAll(-90)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-elevated"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                All -90°
              </button>
              <button
                type="button"
                onClick={() => rotateAll(90)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-elevated"
              >
                <RotateCw className="h-3.5 w-3.5" />
                All +90°
              </button>
              <button
                type="button"
                onClick={() =>
                  setPages((prev) => prev.map((p) => ({ ...p, addedRotation: 0 })))
                }
                className="rounded-xl px-3 py-2 text-xs font-semibold text-studio-muted hover:bg-studio-elevated"
              >
                Reset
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
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {isSaving ? "Saving..." : "Download Rotated PDF"}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {isLoading ? (
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-12 text-center text-sm text-studio-muted">
              Rendering page previews...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {pages.map((page) => (
                <div
                  key={page.pageNumber}
                  className="flex flex-col justify-between rounded-2xl border border-studio-border bg-studio-surface p-3 shadow-card"
                >
                  <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-studio-bg p-2">
                    {page.thumbUrl ? (
                      <img
                        src={page.thumbUrl}
                        alt={`Page ${page.pageNumber}`}
                        style={{ transform: `rotate(${page.addedRotation}deg)` }}
                        className="max-h-full max-w-full rounded border border-studio-border bg-white object-contain transition-transform duration-200"
                      />
                    ) : (
                      <span className="font-mono text-xs text-studio-muted">
                        Page {page.pageNumber}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-studio-ink">
                      P{page.pageNumber}
                      {page.addedRotation !== 0 && (
                        <span className="ml-1 text-orange-600 dark:text-orange-400">+{page.addedRotation}°</span>
                      )}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => rotateSingle(page.pageNumber, -90)}
                        aria-label={`Rotate page ${page.pageNumber} left`}
                        className="rounded-lg border border-studio-border p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => rotateSingle(page.pageNumber, 90)}
                        aria-label={`Rotate page ${page.pageNumber} right`}
                        className="rounded-lg border border-studio-border p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                    </div>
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
