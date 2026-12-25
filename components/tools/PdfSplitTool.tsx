"use client";

import { useState } from "react";
import { Archive, CheckCircle2, Scissors } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  downloadBlob,
  downloadBytes,
  formatBytes,
  isBrowser,
  parsePageRanges,
  stripExtension,
} from "@/lib/browser-utils";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

type SplitMode = "extract" | "each" | "chunk";

interface PageThumb {
  pageNumber: number;
  dataUrl: string;
}

export function PdfSplitTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [thumbnails, setThumbnails] = useState<PageThumb[]>([]);
  const [isLoadingThumbs, setIsLoadingThumbs] = useState<boolean>(false);

  const [mode, setMode] = useState<SplitMode>("extract");
  const [rangeText, setRangeText] = useState<string>("1");
  const [selectedPages, setSelectedPages] = useState<number[]>([1]);
  const [chunkSize, setChunkSize] = useState<number>(2);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setErrorMessage(null);
    setStatusMessage(null);
    setThumbnails([]);
    setIsLoadingThumbs(true);

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();

      setPdfFile(file);
      setPdfBytes(bytes);
      setTotalPages(count);
      setSelectedPages(count > 0 ? [1] : []);
      setRangeText(count >= 2 ? `1-${Math.min(2, count)}` : "1");

      // Render thumbnails up to 48 pages smoothly
      const pdfJsDoc = await openPdfJsDocument(bytes);
      const limit = Math.min(count, 48);
      const rendered: PageThumb[] = [];
      for (let p = 1; p <= limit; p += 1) {
        const res = await renderPdfPageToDataUrl(pdfJsDoc, p, {
          maxWidth: 220,
          mimeType: "image/jpeg",
          quality: 0.78,
          background: "#FFFFFF",
        });
        rendered.push({ pageNumber: p, dataUrl: res.dataUrl });
      }
      await pdfJsDoc.destroy();
      setThumbnails(rendered);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to open PDF file.");
    } finally {
      setIsLoadingThumbs(false);
    }
  };

  const togglePageSelection = (pageNumber: number) => {
    setSelectedPages((prev) => {
      const next = prev.includes(pageNumber)
        ? prev.filter((p) => p !== pageNumber)
        : [...prev, pageNumber].sort((a, b) => a - b);
      setRangeText(next.join(", "));
      return next;
    });
  };

  const handleRangeChange = (nextText: string) => {
    setRangeText(nextText);
    const parsed = parsePageRanges(nextText, totalPages);
    if (!parsed.error) {
      setSelectedPages(parsed.pages);
    }
  };

  const handleSplitExport = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile || totalPages <= 0) return;
    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { PDFDocument } = await import("pdf-lib");
      const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const baseName = stripExtension(pdfFile.name);

      if (mode === "extract") {
        const parsed = parsePageRanges(rangeText, totalPages);
        if (parsed.error) {
          setErrorMessage(parsed.error);
          setIsExporting(false);
          return;
        }
        const outDoc = await PDFDocument.create();
        const indices = parsed.pages.map((p) => p - 1);
        const copied = await outDoc.copyPages(srcDoc, indices);
        for (const page of copied) {
          outDoc.addPage(page);
        }
        const outBytes = await outDoc.save({ useObjectStreams: true });
        downloadBytes(outBytes, `${baseName}-extracted.pdf`);
        setStatusMessage(
          `Extracted ${parsed.pages.length} page(s) (${formatBytes(outBytes.byteLength)}).`
        );
      } else {
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();
        const step = mode === "each" ? 1 : Math.max(1, chunkSize);
        let partIndex = 1;

        for (let start = 0; start < totalPages; start += step) {
          const end = Math.min(totalPages, start + step);
          const indices: number[] = [];
          for (let i = start; i < end; i += 1) indices.push(i);

          const chunkDoc = await PDFDocument.create();
          const copied = await chunkDoc.copyPages(srcDoc, indices);
          for (const page of copied) {
            chunkDoc.addPage(page);
          }
          const chunkBytes = await chunkDoc.save({ useObjectStreams: true });
          const label =
            step === 1
              ? `${baseName}-page-${String(start + 1).padStart(3, "0")}.pdf`
              : `${baseName}-part-${partIndex}-p${start + 1}-${end}.pdf`;
          zip.file(label, chunkBytes);
          partIndex += 1;
        }

        const zipBlob = await zip.generateAsync({ type: "blob" });
        downloadBlob(zipBlob, `${baseName}-split.zip`);
        setStatusMessage(`Exported ${partIndex - 1} split PDF files inside ZIP.`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not split PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to split or extract pages"
          subtitle="Click pages visually, enter custom page ranges (e.g. 1-3, 5), or burst into a ZIP."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-4">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pdfFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {totalPages} {totalPages === 1 ? "page" : "pages"} • {formatBytes(pdfFile.size)}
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

            <div>
              <span className="mb-2 block text-xs font-semibold text-studio-ink">Split Mode</span>
              <div className="space-y-2">
                {[
                  {
                    id: "extract" as SplitMode,
                    title: "Extract selected pages to 1 PDF",
                    desc: "Click thumbnails or enter ranges like 1-3, 5",
                  },
                  {
                    id: "each" as SplitMode,
                    title: "Split every page (ZIP)",
                    desc: "One standalone PDF per page",
                  },
                  {
                    id: "chunk" as SplitMode,
                    title: "Split every N pages (ZIP)",
                    desc: "Fixed batch size per PDF file",
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={[
                      "w-full rounded-xl border p-3 text-left transition",
                      mode === opt.id
                        ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/45"
                        : "border-studio-border bg-studio-surface hover:border-slate-300 dark:hover:border-slate-600",
                    ].join(" ")}
                  >
                    <p className="text-xs font-bold text-studio-ink">{opt.title}</p>
                    <p className="mt-0.5 text-[11px] text-studio-muted">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {mode === "extract" && (
              <div>
                <label htmlFor="split-range" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                  Pages or Ranges (1–{totalPages})
                </label>
                <input
                  id="split-range"
                  type="text"
                  value={rangeText}
                  onChange={(e) => handleRangeChange(e.target.value)}
                  placeholder="e.g. 1-3, 5, 8-10"
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 font-mono text-sm text-studio-ink focus:border-amber-500 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const all = Array.from({ length: totalPages }, (_, i) => i + 1);
                      setSelectedPages(all);
                      setRangeText(`1-${totalPages}`);
                    }}
                    className="rounded-lg bg-studio-bg px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:bg-studio-elevated"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const odd = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
                        (p) => p % 2 === 1
                      );
                      setSelectedPages(odd);
                      setRangeText(odd.join(", "));
                    }}
                    className="rounded-lg bg-studio-bg px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:bg-studio-elevated"
                  >
                    Odd Pages
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const even = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
                        (p) => p % 2 === 0
                      );
                      setSelectedPages(even);
                      setRangeText(even.join(", "));
                    }}
                    className="rounded-lg bg-studio-bg px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:bg-studio-elevated"
                  >
                    Even Pages
                  </button>
                </div>
              </div>
            )}

            {mode === "chunk" && (
              <div>
                <label htmlFor="chunk-size" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                  Pages per Output PDF
                </label>
                <input
                  id="chunk-size"
                  type="number"
                  min={1}
                  max={Math.max(1, totalPages)}
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 font-mono text-sm text-studio-ink"
                />
              </div>
            )}

            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleSplitExport()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
            >
              {mode === "extract" ? (
                <Scissors className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
              {isExporting
                ? "Processing..."
                : mode === "extract"
                  ? "Extract Selected PDF"
                  : "Split & Download ZIP"}
            </button>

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
          </div>

          {/* Page Thumbnails Grid */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-8">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                Page Preview {mode === "extract" ? "(click pages to toggle selection)" : ""}
              </span>
              {totalPages > 48 && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  Showing first 48 thumbnails; all {totalPages} pages remain selectable by range.
                </span>
              )}
            </div>

            {isLoadingThumbs ? (
              <div className="flex min-h-[240px] items-center justify-center text-sm text-studio-muted">
                Rendering PDF page previews in browser...
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                {thumbnails.map((thumb) => {
                  const isSelected = selectedPages.includes(thumb.pageNumber);
                  return (
                    <button
                      key={thumb.pageNumber}
                      type="button"
                      onClick={() => {
                        if (mode === "extract") togglePageSelection(thumb.pageNumber);
                      }}
                      className={[
                        "group relative overflow-hidden rounded-xl border bg-studio-bg p-2 text-left transition",
                        mode === "extract" && isSelected
                          ? "border-amber-500 ring-2 ring-amber-500/25"
                          : "border-studio-border hover:border-slate-300 dark:hover:border-slate-600",
                      ].join(" ")}
                    >
                      <img
                        src={thumb.dataUrl}
                        alt={`Page ${thumb.pageNumber}`}
                        className="aspect-[3/4] w-full rounded border border-studio-border bg-white object-contain"
                      />
                      <div className="mt-2 flex items-center justify-between px-1">
                        <span className="font-mono text-xs font-semibold text-studio-ink">
                          Page {thumb.pageNumber}
                        </span>
                        {mode === "extract" && isSelected && (
                          <CheckCircle2 className="h-4 w-4 text-amber-600" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
