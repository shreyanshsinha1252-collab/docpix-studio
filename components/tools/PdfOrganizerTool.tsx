"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Eraser,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBytes, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

interface OrganizedPageItem {
  id: string;
  originalIndex: number; // 0-based index in original PDF
  originalPageNum: number;
  addedRotation: number; // 0, 90, 180, 270
  thumbUrl: string;
  isBlank: boolean;
}

type NumberPosition = "none" | "bottom-center" | "bottom-right";

async function detectBlankThumbnail(dataUrl: string): Promise<boolean> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Thumbnail decode failed."));
    img.src = dataUrl;
  });

  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0, 96, 128);
  const data = ctx.getImageData(0, 0, 96, 128).data;

  // Count pixels significantly darker than white paper (ignore outer 4px edges)
  let inkPixels = 0;
  for (let y = 4; y < 124; y += 1) {
    for (let x = 4; x < 92; x += 1) {
      const idx = (y * 96 + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < 238) {
        inkPixels += 1;
      }
    }
  }
  const totalSampled = 88 * 120;
  return inkPixels / totalSampled < 0.0025;
}

export function PdfOrganizerTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState<OrganizedPageItem[]>([]);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);

  const [addBorders, setAddBorders] = useState<boolean>(false);
  const [numberPosition, setNumberPosition] = useState<NumberPosition>("none");
  const [numberFormat, setNumberFormat] = useState<"short" | "full">("full");

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setIsLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdfJsDoc = await openPdfJsDocument(bytes);
      const count = pdfJsDoc.numPages;
      const loaded: OrganizedPageItem[] = [];

      for (let p = 1; p <= count; p += 1) {
        const rendered = await renderPdfPageToDataUrl(pdfJsDoc, p, {
          maxWidth: 240,
          mimeType: "image/jpeg",
          quality: 0.78,
          background: "#FFFFFF",
        });
        const isBlank = await detectBlankThumbnail(rendered.dataUrl);
        loaded.push({
          id: `page-${p}-${Date.now()}`,
          originalIndex: p - 1,
          originalPageNum: p,
          addedRotation: 0,
          thumbUrl: rendered.dataUrl,
          isBlank,
        });
      }

      await pdfJsDoc.destroy();
      setPdfFile(file);
      setPdfBytes(bytes);
      setPages(loaded);
      const blankCount = loaded.filter((p) => p.isBlank).length;
      if (blankCount > 0) {
        setStatusMessage(`Detected ${blankCount} likely blank page(s) — click "Remove Blank Pages" to clean them.`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not load PDF.");
    } finally {
      setIsLoading(false);
    }
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleDropReorder = (targetIdx: number) => {
    if (draggedIdx === null || draggedIdx === targetIdx) {
      setDraggedIdx(null);
      return;
    }
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(draggedIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setDraggedIdx(null);
  };

  const rotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, addedRotation: (p.addedRotation + delta + 360) % 360 } : p
      )
    );
  };

  const deletePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const removeBlankPages = () => {
    const blanks = pages.filter((p) => p.isBlank).length;
    if (blanks === 0) {
      setStatusMessage("No blank pages detected.");
      return;
    }
    if (blanks >= pages.length) {
      setErrorMessage("Cannot remove all pages because every page appears blank.");
      return;
    }
    setPages((prev) => prev.filter((p) => !p.isBlank));
    setStatusMessage(`Removed ${blanks} blank page(s).`);
  };

  const handleExportPdf = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile || pages.length === 0) return;
    setIsSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { PDFDocument, StandardFonts, degrees, rgb } = await import("pdf-lib");
      const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const outDoc = await PDFDocument.create();
      const font =
        numberPosition !== "none" ? await outDoc.embedFont(StandardFonts.Helvetica) : null;

      const indices = pages.map((p) => p.originalIndex);
      const copied = await outDoc.copyPages(srcDoc, indices);

      for (let i = 0; i < copied.length; i += 1) {
        const page = copied[i];
        const meta = pages[i];
        if (meta.addedRotation !== 0) {
          const curAngle = page.getRotation().angle;
          page.setRotation(degrees((curAngle + meta.addedRotation) % 360));
        }

        const { width, height } = page.getSize();
        if (addBorders) {
          page.drawRectangle({
            x: 12,
            y: 12,
            width: Math.max(10, width - 24),
            height: Math.max(10, height - 24),
            borderColor: rgb(0.55, 0.6, 0.68),
            borderWidth: 1,
          });
        }

        if (numberPosition !== "none" && font) {
          const label =
            numberFormat === "full" ? `Page ${i + 1} of ${copied.length}` : `${i + 1}`;
          const fontSize = 10;
          const txtW = font.widthOfTextAtSize(label, fontSize);
          const x =
            numberPosition === "bottom-center"
              ? (width - txtW) / 2
              : Math.max(20, width - txtW - 24);
          page.drawText(label, {
            x,
            y: 18,
            size: fontSize,
            font,
            color: rgb(0.25, 0.3, 0.38),
          });
        }

        outDoc.addPage(page);
      }

      const outBytes = await outDoc.save({ useObjectStreams: true });
      downloadBytes(outBytes, `${stripExtension(pdfFile.name)}-organized.pdf`);
      setStatusMessage(
        `Saved organized PDF with ${copied.length} page(s) (${formatBytes(outBytes.byteLength)}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save organized PDF.");
    } finally {
      setIsSaving(false);
    }
  };

  const blankCount = pages.filter((p) => p.isBlank).length;

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to organize, clean, and number pages"
          subtitle="Drag-and-drop reorder pages, rotate individual pages, auto-detect blank pages, and add page numbers or crisp page borders."
        />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card">
            <div>
              <p className="text-sm font-bold text-studio-ink">{pdfFile.name}</p>
              <p className="font-mono text-xs text-studio-muted">
                {pages.length} active page(s) • {formatBytes(pdfFile.size)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={removeBlankPages}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <Eraser className="h-3.5 w-3.5" />
                Remove Blank Pages ({blankCount})
              </button>

              <label className="inline-flex items-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink">
                <input
                  type="checkbox"
                  checked={addBorders}
                  onChange={(e) => setAddBorders(e.target.checked)}
                  className="rounded border-slate-300 accent-rose-600"
                />
                Page borders
              </label>

              <select
                aria-label="Page numbers"
                value={numberPosition}
                onChange={(e) => setNumberPosition(e.target.value as NumberPosition)}
                className="rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink"
              >
                <option value="none">No page numbers</option>
                <option value="bottom-center">Numbers: Bottom Center</option>
                <option value="bottom-right">Numbers: Bottom Right</option>
              </select>

              {numberPosition !== "none" && (
                <select
                  aria-label="Number style"
                  value={numberFormat}
                  onChange={(e) => setNumberFormat(e.target.value as "short" | "full")}
                  className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-2 text-xs font-semibold text-studio-ink"
                >
                  <option value="full">Page 1 of N</option>
                  <option value="short">1, 2, 3</option>
                </select>
              )}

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
                disabled={isSaving || pages.length === 0}
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {isSaving ? "Saving..." : "Save Organized PDF"}
              </button>
            </div>
          </div>

          {statusMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {isLoading ? (
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-12 text-center text-sm text-studio-muted">
              Rendering thumbnails &amp; scanning for blank pages...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {pages.map((page, idx) => (
                <div
                  key={page.id}
                  draggable
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropReorder(idx)}
                  className={[
                    "flex cursor-grab flex-col justify-between rounded-2xl border bg-studio-surface p-3 shadow-card transition active:cursor-grabbing",
                    page.isBlank
                      ? "border-amber-400 ring-1 ring-amber-400/40"
                      : "border-studio-border",
                  ].join(" ")}
                >
                  <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-studio-bg p-2">
                    <img
                      src={page.thumbUrl}
                      alt={`Original page ${page.originalPageNum}`}
                      style={{ transform: `rotate(${page.addedRotation}deg)` }}
                      className={[
                        "max-h-full max-w-full rounded border bg-white object-contain transition-transform duration-200",
                        addBorders ? "border-slate-500 ring-1 ring-slate-400" : "border-studio-border",
                      ].join(" ")}
                    />
                    {page.isBlank && (
                      <span className="absolute left-2 top-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                        Blank?
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-studio-ink">
                        #{idx + 1}{" "}
                        <span className="font-normal text-studio-muted">
                          (orig {page.originalPageNum})
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={pages.length <= 1}
                        onClick={() => deletePage(page.id)}
                        aria-label={`Delete page ${idx + 1}`}
                        className="rounded p-1 text-studio-muted hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, -1)}
                          aria-label="Move page earlier"
                          className="rounded border border-studio-border p-1 text-studio-muted hover:bg-studio-elevated disabled:opacity-30"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => movePage(idx, 1)}
                          aria-label="Move page later"
                          className="rounded border border-studio-border p-1 text-studio-muted hover:bg-studio-elevated disabled:opacity-30"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => rotatePage(page.id, -90)}
                          aria-label="Rotate left"
                          className="rounded border border-studio-border p-1 text-studio-muted hover:bg-studio-elevated"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotatePage(page.id, 90)}
                          aria-label="Rotate right"
                          className="rounded border border-studio-border p-1 text-studio-muted hover:bg-studio-elevated"
                        >
                          <RotateCw className="h-3 w-3" />
                        </button>
                      </div>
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
