"use client";

import { useState } from "react";
import { Download, Info, Minimize2, Sparkles } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBytes, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { openPdfJsDocument } from "@/lib/pdf-client";

type CompressionMode = "lossless" | "raster";
type CompressionLevel = "low" | "recommended" | "high";
type TargetUnit = "KB" | "MB";

const LEVEL_SETTINGS: Record<CompressionLevel, { label: string; desc: string; dpi: number; quality: number }> = {
  low: { label: "Low", desc: "150 DPI • High clarity", dpi: 150, quality: 82 },
  recommended: { label: "Recommended", desc: "110 DPI • Balanced", dpi: 110, quality: 68 },
  high: { label: "High", desc: "78 DPI • Max shrink", dpi: 78, quality: 48 },
};

export function PdfCompressTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);

  const [mode, setMode] = useState<CompressionMode>("raster");
  const [level, setLevel] = useState<CompressionLevel>("recommended");
  const [dpi, setDpi] = useState<number>(110);
  const [jpegQuality, setJpegQuality] = useState<number>(68);
  const [stripMetadata, setStripMetadata] = useState<boolean>(true);

  const [targetValue, setTargetValue] = useState<string>("500");
  const [targetUnit, setTargetUnit] = useState<TargetUnit>("KB");

  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [resultBytes, setResultBytes] = useState<Uint8Array | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setErrorMessage(null);
    setStatusMessage(null);
    setResultBytes(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      setPdfFile(file);
      setPdfBytes(bytes);
      setPageCount(doc.getPageCount());
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load PDF.");
    }
  };

  const compressRasterAt = async (
    bytes: Uint8Array,
    targetDpi: number,
    targetQ: number,
    labelPrefix: string
  ): Promise<Uint8Array> => {
    const { PDFDocument } = await import("pdf-lib");
    const pdfJsDoc = await openPdfJsDocument(bytes);
    const outDoc = await PDFDocument.create();
    const scale = targetDpi / 72;

    try {
      for (let p = 1; p <= pdfJsDoc.numPages; p += 1) {
        setProgressText(`${labelPrefix} page ${p} of ${pdfJsDoc.numPages}...`);
        const page = await pdfJsDoc.getPage(p);
        const baseViewport = page.getViewport({ scale: 1 });
        const renderViewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(renderViewport.width));
        canvas.height = Math.max(1, Math.round(renderViewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable.");

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport: renderViewport,
        }).promise;

        const jpgDataUrl = canvas.toDataURL("image/jpeg", targetQ / 100);
        const jpgResponse = await fetch(jpgDataUrl);
        const jpgArrayBuffer = await jpgResponse.arrayBuffer();
        const embeddedJpg = await outDoc.embedJpg(jpgArrayBuffer);

        const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
        outPage.drawImage(embeddedJpg, {
          x: 0,
          y: 0,
          width: baseViewport.width,
          height: baseViewport.height,
        });
      }
      return outDoc.save({ useObjectStreams: true });
    } finally {
      await pdfJsDoc.destroy();
    }
  };

  const handleCompress = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    setIsCompressing(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setResultBytes(null);

    try {
      if (mode === "lossless") {
        const { PDFDocument } = await import("pdf-lib");
        setProgressText("Optimizing PDF object streams...");
        const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        if (stripMetadata) {
          srcDoc.setTitle("");
          srcDoc.setAuthor("");
          srcDoc.setSubject("");
          srcDoc.setKeywords([]);
          srcDoc.setCreator("DocPix Studio");
          srcDoc.setProducer("DocPix Studio");
        }
        const out = await srcDoc.save({ useObjectStreams: true });
        setResultBytes(out);
      } else {
        const out = await compressRasterAt(pdfBytes, dpi, jpegQuality, "Recompressing");
        setResultBytes(out);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Compression failed.");
    } finally {
      setIsCompressing(false);
      setProgressText("");
    }
  };

  const handleCompressToTarget = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    const rawVal = Number.parseFloat(targetValue);
    const kb = targetUnit === "MB" ? rawVal * 1024 : rawVal;
    if (!Number.isFinite(kb) || kb < 20) {
      setErrorMessage("Enter a target size of at least 20 KB.");
      return;
    }

    const maxBytes = Math.round(kb * 1024);
    setMode("raster");
    setIsCompressing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      // Try lossless first in case original is vector-compact or near target
      const { PDFDocument } = await import("pdf-lib");
      const losslessDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const losslessBytes = await losslessDoc.save({ useObjectStreams: true });
      if (losslessBytes.byteLength <= maxBytes) {
        setResultBytes(losslessBytes);
        setStatusMessage(
          `Already under ${targetValue} ${targetUnit} with lossless stream optimization (${formatBytes(losslessBytes.byteLength)}).`
        );
        return;
      }

      const steps: { dpi: number; q: number }[] = [
        { dpi: 130, q: 76 },
        { dpi: 105, q: 64 },
        { dpi: 86, q: 52 },
        { dpi: 72, q: 38 },
        { dpi: 60, q: 28 },
      ];

      let best = losslessBytes;
      for (const step of steps) {
        const candidate = await compressRasterAt(
          pdfBytes,
          step.dpi,
          step.q,
          `Trying ${step.dpi} DPI / ${step.q}%`
        );
        if (candidate.byteLength < best.byteLength) {
          best = candidate;
          setDpi(step.dpi);
          setJpegQuality(step.q);
        }
        if (candidate.byteLength <= maxBytes) {
          setResultBytes(candidate);
          setStatusMessage(
            `Hit target under ${targetValue} ${targetUnit} at ${step.dpi} DPI / ${step.q}% (${formatBytes(candidate.byteLength)}).`
          );
          return;
        }
      }

      setResultBytes(best);
      setStatusMessage(
        `Best-effort compression reached ${formatBytes(best.byteLength)} (browser minimum raster floor).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Target compression failed.");
    } finally {
      setIsCompressing(false);
      setProgressText("");
    }
  };

  const applyLevelPreset = (nextLevel: CompressionLevel) => {
    setMode("raster");
    setLevel(nextLevel);
    setDpi(LEVEL_SETTINGS[nextLevel].dpi);
    setJpegQuality(LEVEL_SETTINGS[nextLevel].quality);
  };

  const savingsPct =
    pdfFile && resultBytes && pdfFile.size > 0
      ? Math.round(((pdfFile.size - resultBytes.byteLength) / pdfFile.size) * 100)
      : null;

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to compress"
          subtitle="Choose Low, Recommended, or High compression presets, lossless optimization, or target KB/MB size."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-6">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pdfFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {pageCount} {pageCount === 1 ? "page" : "pages"} • Original:{" "}
                  {formatBytes(pdfFile.size)}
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
              <span className="block text-xs font-semibold text-studio-ink">Compression Mode</span>

              <button
                type="button"
                onClick={() => setMode("raster")}
                className={[
                  "w-full rounded-xl border p-3.5 text-left transition",
                  mode === "raster"
                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/45"
                    : "border-studio-border bg-studio-surface hover:border-slate-300 dark:hover:border-slate-600",
                ].join(" ")}
              >
                <p className="text-xs font-bold text-studio-ink">
                  Strong Compression (Low / Recommended / High / Target Size)
                </p>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Best for scanned PDFs and photo-heavy documents. Converts pages into compressed
                  JPEG pages (text becomes non-selectable).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode("lossless")}
                className={[
                  "w-full rounded-xl border p-3.5 text-left transition",
                  mode === "lossless"
                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/45"
                    : "border-studio-border bg-studio-surface hover:border-slate-300 dark:hover:border-slate-600",
                ].join(" ")}
              >
                <p className="text-xs font-bold text-studio-ink">
                  Smart Lossless Stream Optimize (Vector-Safe)
                </p>
                <p className="mt-0.5 text-[11px] text-studio-muted">
                  Keeps selectable text and crisp vector graphics while compacting PDF object
                  streams and clearing optional metadata.
                </p>
              </button>
            </div>

            {mode === "raster" ? (
              <div className="space-y-4 rounded-xl border border-studio-border bg-studio-bg p-4">
                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-studio-ink">
                    Compression Level Preset
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(["low", "recommended", "high"] as CompressionLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => applyLevelPreset(lvl)}
                        className={[
                          "rounded-xl border p-2 text-center transition",
                          level === lvl
                            ? "border-emerald-600 bg-studio-surface text-emerald-700 shadow-sm dark:text-emerald-300"
                            : "border-studio-border bg-studio-surface/60 text-studio-muted",
                        ].join(" ")}
                      >
                        <span className="block text-xs font-bold">{LEVEL_SETTINGS[lvl].label}</span>
                        <span className="block text-[10px]">{LEVEL_SETTINGS[lvl].desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="pdf-dpi" className="font-semibold text-studio-ink">
                      Target Page Resolution
                    </label>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      {dpi} DPI
                    </span>
                  </div>
                  <input
                    id="pdf-dpi"
                    type="range"
                    min={60}
                    max={200}
                    step={5}
                    value={dpi}
                    onChange={(e) => setDpi(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="pdf-jpg-q" className="font-semibold text-studio-ink">
                      Image JPEG Quality
                    </label>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      {jpegQuality}%
                    </span>
                  </div>
                  <input
                    id="pdf-jpg-q"
                    type="range"
                    min={25}
                    max={92}
                    value={jpegQuality}
                    onChange={(e) => setJpegQuality(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>
            ) : (
              <label className="flex items-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-xs font-medium text-studio-ink">
                <input
                  type="checkbox"
                  checked={stripMetadata}
                  onChange={(e) => setStripMetadata(e.target.checked)}
                  className="rounded border-slate-300 accent-emerald-600"
                />
                Strip document author/subject/title metadata tags
              </label>
            )}

            {/* Best-effort Target Size */}
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-800/70 dark:bg-emerald-950/35">
              <span className="block text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                Best-Effort Target Size (KB / MB)
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={20}
                  step={targetUnit === "MB" ? 0.1 : 10}
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="w-24 rounded-lg border border-emerald-200 bg-studio-surface px-2.5 py-1.5 font-mono text-sm text-studio-ink dark:border-emerald-800"
                />
                <select
                  aria-label="Target PDF unit"
                  value={targetUnit}
                  onChange={(e) => setTargetUnit(e.target.value as TargetUnit)}
                  className="rounded-lg border border-emerald-200 bg-studio-surface px-2 py-1.5 text-xs font-bold text-studio-ink dark:border-emerald-800"
                >
                  <option value="KB">KB</option>
                  <option value="MB">MB</option>
                </select>
                <button
                  type="button"
                  disabled={isCompressing}
                  onClick={() => void handleCompressToTarget()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Auto-Fit Target
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={isCompressing}
              onClick={() => void handleCompress()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              <Minimize2 className="h-4 w-4" />
              {isCompressing ? progressText || "Compressing..." : "Compress PDF"}
            </button>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {errorMessage}
              </div>
            )}
            {statusMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                {statusMessage}
              </div>
            )}

            <div className="rounded-2xl border border-studio-border bg-studio-surface p-6 shadow-card">
              <h2 className="text-sm font-bold text-studio-ink">Compression Result</h2>
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div className="rounded-xl bg-studio-bg p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                    Before
                  </span>
                  <p className="mt-1 font-mono text-xl font-bold text-studio-ink">
                    {formatBytes(pdfFile.size)}
                  </p>
                </div>
                <div className="rounded-xl bg-studio-bg p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                    After
                  </span>
                  <p className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-300">
                    {resultBytes ? formatBytes(resultBytes.byteLength) : "—"}
                  </p>
                </div>
              </div>

              {resultBytes && savingsPct !== null && (
                <div className="mt-4 space-y-4">
                  <div
                    className={[
                      "rounded-xl border px-4 py-3 text-xs font-semibold",
                      savingsPct > 0
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                        : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
                    ].join(" ")}
                  >
                    {savingsPct > 0
                      ? `Reduced file size by ${savingsPct}% (${formatBytes(pdfFile.size - resultBytes.byteLength)} saved).`
                      : "This PDF is already tightly compressed under these settings. Try High compression or Auto-Fit Target."}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(
                        resultBytes,
                        `${stripExtension(pdfFile.name)}-compressed.pdf`
                      )
                    }
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-studio-ink px-4 py-3 text-sm font-bold text-studio-bg hover:opacity-90"
                  >
                    <Download className="h-4 w-4" />
                    Download Compressed PDF
                  </button>
                </div>
              )}

              <div className="mt-5 flex items-start gap-2 rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-muted">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-studio-muted" />
                <p>
                  Because processing happens 100% in your browser without server-side Ghostscript,
                  vector-only text PDFs see modest savings in Lossless mode, while scanned or
                  photo-heavy PDFs shrink dramatically with Low / Recommended / High presets.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
