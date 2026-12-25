"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Info, Link2, Link2Off, Percent, RefreshCw, Sparkles } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBlob,
  formatBytes,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";
import {
  type DimensionUnit,
  fromPixels,
  injectJpegDpi,
  injectPngDpi,
  toPixels,
} from "@/lib/image-dpi";

type OutputFormat = "image/jpeg" | "image/png" | "image/webp";
type TargetUnit = "KB" | "MB";

const FORMAT_META: Record<OutputFormat, { label: string; ext: string; supportsQuality: boolean }> = {
  "image/jpeg": { label: "JPG", ext: "jpg", supportsQuality: true },
  "image/png": { label: "PNG", ext: "png", supportsQuality: false },
  "image/webp": { label: "WEBP", ext: "webp", supportsQuality: true },
};

const QUICK_SIZE_TARGETS: { label: string; value: number; unit: TargetUnit }[] = [
  { label: "20 KB", value: 20, unit: "KB" },
  { label: "50 KB", value: 50, unit: "KB" },
  { label: "100 KB", value: 100, unit: "KB" },
  { label: "200 KB", value: 200, unit: "KB" },
  { label: "500 KB", value: 500, unit: "KB" },
  { label: "1 MB", value: 1, unit: "MB" },
];

export function ResizeCompressTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const [unit, setUnit] = useState<DimensionUnit>("px");
  const [dpi, setDpi] = useState<number>(300);
  const [keepPixelsOnDpiChange, setKeepPixelsOnDpiChange] = useState<boolean>(true);
  const [widthPx, setWidthPx] = useState<number>(0);
  const [heightPx, setHeightPx] = useState<number>(0);
  const [scalePct, setScalePct] = useState<number>(100);
  const [lockAspect, setLockAspect] = useState<boolean>(true);

  const [format, setFormat] = useState<OutputFormat>("image/jpeg");
  const [quality, setQuality] = useState<number>(82);
  const [matteColor, setMatteColor] = useState<string>("#ffffff");
  const [targetValue, setTargetValue] = useState<string>("100");
  const [targetUnit, setTargetUnit] = useState<TargetUnit>("KB");

  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isFittingTarget, setIsFittingTarget] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sourceUrlRef = useRef<string | null>(null);
  const outputUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    };
  }, []);

  const handleFileSelect = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setErrorMessage(null);
    setStatusMessage(null);

    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    const nextUrl = URL.createObjectURL(file);
    sourceUrlRef.current = nextUrl;

    try {
      const img = await loadImageElement(nextUrl);
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      setSourceFile(file);
      setSourceUrl(nextUrl);
      setNaturalSize({ w, h });
      setWidthPx(w);
      setHeightPx(h);
      setScalePct(100);
      if (file.type === "image/png") {
        setFormat("image/png");
      } else if (file.type === "image/webp") {
        setFormat("image/webp");
      } else {
        setFormat("image/jpeg");
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not load selected image.");
    }
  };

  const renderProcessedBlob = useCallback(
    async (
      targetWidthPx: number,
      targetHeightPx: number,
      outFormat: OutputFormat,
      outQualityPct: number,
      outDpi: number,
      outMatte: string
    ): Promise<Blob> => {
      if (!isBrowser() || !sourceUrl) {
        throw new Error("No source image loaded.");
      }
      const img = await loadImageElement(sourceUrl);
      const safeW = Math.max(1, Math.min(10000, Math.round(targetWidthPx)));
      const safeH = Math.max(1, Math.min(10000, Math.round(targetHeightPx)));

      const canvas = document.createElement("canvas");
      canvas.width = safeW;
      canvas.height = safeH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Browser 2D canvas unavailable.");
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      if (outFormat === "image/jpeg") {
        ctx.fillStyle = outMatte;
        ctx.fillRect(0, 0, safeW, safeH);
      }
      ctx.drawImage(img, 0, 0, safeW, safeH);

      const rawBlob = await canvasToBlob(
        canvas,
        outFormat,
        FORMAT_META[outFormat].supportsQuality ? outQualityPct / 100 : undefined
      );

      if (outFormat === "image/jpeg") {
        return injectJpegDpi(rawBlob, outDpi);
      }
      if (outFormat === "image/png") {
        return injectPngDpi(rawBlob, outDpi);
      }
      return rawBlob;
    },
    [sourceUrl]
  );

  useEffect(() => {
    if (!sourceUrl || widthPx <= 0 || heightPx <= 0) return;
    let cancelled = false;
    setIsProcessing(true);

    const timer = window.setTimeout(async () => {
      try {
        const blob = await renderProcessedBlob(
          widthPx,
          heightPx,
          format,
          quality,
          dpi,
          matteColor
        );
        if (cancelled) return;
        const nextOutUrl = URL.createObjectURL(blob);
        if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
        outputUrlRef.current = nextOutUrl;
        setOutputBlob(blob);
        setOutputUrl(nextOutUrl);
        setErrorMessage(null);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to process image.");
        }
      } finally {
        if (!cancelled) setIsProcessing(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [dpi, format, heightPx, matteColor, quality, renderProcessedBlob, sourceUrl, widthPx]);

  const handleDpiChange = (nextDpiRaw: number) => {
    const nextDpi = Math.max(72, Math.min(1200, Math.round(nextDpiRaw) || 300));
    if (!keepPixelsOnDpiChange && unit !== "px" && widthPx > 0 && heightPx > 0) {
      const physW = fromPixels(widthPx, unit, dpi);
      const physH = fromPixels(heightPx, unit, dpi);
      setWidthPx(Math.max(1, toPixels(physW, unit, nextDpi)));
      setHeightPx(Math.max(1, toPixels(physH, unit, nextDpi)));
    }
    setDpi(nextDpi);
  };

  const updateWidthInUnit = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return;
    const nextW = Math.max(1, toPixels(val, unit, dpi));
    setWidthPx(nextW);
    if (lockAspect && naturalSize.w > 0 && naturalSize.h > 0) {
      setHeightPx(Math.max(1, Math.round((nextW * naturalSize.h) / naturalSize.w)));
    }
    if (naturalSize.w > 0) {
      setScalePct(Math.round((nextW / naturalSize.w) * 100));
    }
  };

  const updateHeightInUnit = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return;
    const nextH = Math.max(1, toPixels(val, unit, dpi));
    setHeightPx(nextH);
    if (lockAspect && naturalSize.w > 0 && naturalSize.h > 0) {
      setWidthPx(Math.max(1, Math.round((nextH * naturalSize.w) / naturalSize.h)));
    }
    if (naturalSize.h > 0) {
      setScalePct(Math.round((nextH / naturalSize.h) * 100));
    }
  };

  const applyScalePercent = (pct: number) => {
    if (naturalSize.w <= 0) return;
    const clamped = Math.max(5, Math.min(300, Math.round(pct)));
    setScalePct(clamped);
    setWidthPx(Math.max(1, Math.round((naturalSize.w * clamped) / 100)));
    setHeightPx(Math.max(1, Math.round((naturalSize.h * clamped) / 100)));
    setStatusMessage(`Scaled to ${clamped}% of original dimensions.`);
  };

  const fitToMaxBytes = async (
    maxBytes: number,
    baseW: number,
    baseH: number,
    preferredFormat: OutputFormat,
    targetDpi: number,
    label: string
  ) => {
    setIsFittingTarget(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const targetFmt: OutputFormat = preferredFormat === "image/png" ? "image/jpeg" : preferredFormat;
      if (format !== targetFmt) {
        setFormat(targetFmt);
      }

      let low = 12;
      let high = 98;
      let bestQuality = 12;
      let bestBlob = await renderProcessedBlob(baseW, baseH, targetFmt, 12, targetDpi, matteColor);

      if (bestBlob.size <= maxBytes) {
        for (let i = 0; i < 7; i += 1) {
          const mid = Math.round((low + high) / 2);
          const candidate = await renderProcessedBlob(
            baseW,
            baseH,
            targetFmt,
            mid,
            targetDpi,
            matteColor
          );
          if (candidate.size <= maxBytes) {
            bestQuality = mid;
            bestBlob = candidate;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        setWidthPx(baseW);
        setHeightPx(baseH);
        setQuality(bestQuality);
        setStatusMessage(
          `Fitted ${label} at ${bestQuality}% quality (${formatBytes(bestBlob.size)}).`
        );
      } else {
        let scale = 0.85;
        let fittedW = baseW;
        let fittedH = baseH;
        let candidate = bestBlob;

        while (candidate.size > maxBytes && scale >= 0.15) {
          fittedW = Math.max(32, Math.round(baseW * scale));
          fittedH = Math.max(32, Math.round(baseH * scale));
          candidate = await renderProcessedBlob(
            fittedW,
            fittedH,
            targetFmt,
            45,
            targetDpi,
            matteColor
          );
          scale -= 0.1;
        }
        setWidthPx(fittedW);
        setHeightPx(fittedH);
        setQuality(45);
        setStatusMessage(
          `Resized ${label} to ${fittedW}×${fittedH}px at 45% quality (${formatBytes(candidate.size)}).`
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not fit target file size.");
    } finally {
      setIsFittingTarget(false);
    }
  };

  const handleFitTargetSize = async (customVal?: number, customUnitArg?: TargetUnit) => {
    if (!sourceUrl || widthPx <= 0 || heightPx <= 0) return;
    const val = customVal ?? Number.parseFloat(targetValue);
    const activeUnit = customUnitArg ?? targetUnit;
    const kbEquiv = activeUnit === "MB" ? val * 1024 : val;
    if (!Number.isFinite(kbEquiv) || kbEquiv < 5) {
      setErrorMessage("Enter a target size of at least 5 KB.");
      return;
    }
    const maxBytes = Math.round(kbEquiv * 1024);
    await fitToMaxBytes(maxBytes, widthPx, heightPx, format, dpi, `under ${val} ${activeUnit}`);
  };

  const applyExamPreset = async (preset: "photo" | "signature" | "thumb") => {
    if (!sourceUrl || naturalSize.w <= 0) return;

    if (preset === "photo") {
      // Photo (20-50 KB): 35x45mm @ 200 DPI -> ~276x354 px, target <= 48 KB
      const w = 276;
      const h = 354;
      setUnit("mm");
      setDpi(200);
      setLockAspect(false);
      setTargetValue("48");
      setTargetUnit("KB");
      await fitToMaxBytes(48 * 1024, w, h, "image/jpeg", 200, "Exam Photo (20–50 KB)");
    } else if (preset === "signature") {
      // Signature (10-20 KB): max 350x150 px aspect preserved, target <= 18 KB
      const ratio = Math.min(350 / naturalSize.w, 150 / naturalSize.h, 1);
      const w = Math.max(80, Math.round(naturalSize.w * ratio));
      const h = Math.max(40, Math.round(naturalSize.h * ratio));
      setUnit("px");
      setDpi(200);
      setTargetValue("18");
      setTargetUnit("KB");
      await fitToMaxBytes(18 * 1024, w, h, "image/jpeg", 200, "Signature (10–20 KB)");
    } else {
      // Thumb Impression / Document scan: max 1100 px wide, target <= 95 KB
      const ratio = Math.min(1100 / naturalSize.w, 1);
      const w = Math.max(120, Math.round(naturalSize.w * ratio));
      const h = Math.max(120, Math.round(naturalSize.h * ratio));
      setUnit("px");
      setDpi(150);
      setTargetValue("95");
      setTargetUnit("KB");
      await fitToMaxBytes(95 * 1024, w, h, "image/jpeg", 150, "Thumb / Doc Scan (<100 KB)");
    }
  };

  const handleDownload = () => {
    if (!outputBlob || !sourceFile) return;
    const base = stripExtension(sourceFile.name);
    const ext = FORMAT_META[format].ext;
    downloadBlob(outputBlob, `${base}-${widthPx}x${heightPx}-${dpi}dpi.${ext}`);
  };

  const sizeDeltaPct =
    sourceFile && outputBlob && sourceFile.size > 0
      ? Math.round(((outputBlob.size - sourceFile.size) / sourceFile.size) * 100)
      : null;

  return (
    <div className="space-y-6">
      {!sourceFile ? (
        <FileDropzone
          accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/*"
          onFilesSelected={handleFileSelect}
          title="Drop an image here to resize, change DPI & compress"
          subtitle="Resize by exact pixels, percentage, or cm/mm/inch; change DPI metadata (72–600); and compress under exact KB/MB exam form limits."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-3 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{sourceFile.name}</p>
                <p className="text-xs text-studio-muted">
                  Original: {naturalSize.w} × {naturalSize.h} px ({formatBytes(sourceFile.size)})
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                Change Image
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files) void handleFileSelect(Array.from(e.target.files));
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Quick Exam & Gov Form Presets */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/35">
              <span className="mb-2 block text-xs font-bold text-indigo-950 dark:text-indigo-200">
                Quick Exam / Gov Form Presets
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={isFittingTarget}
                  onClick={() => void applyExamPreset("photo")}
                  className="rounded-lg border border-indigo-200 bg-studio-surface px-2 py-2 text-center text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/70"
                >
                  Photo
                  <span className="block font-mono text-[10px] font-normal text-studio-muted">
                    20–50 KB
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isFittingTarget}
                  onClick={() => void applyExamPreset("signature")}
                  className="rounded-lg border border-indigo-200 bg-studio-surface px-2 py-2 text-center text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/70"
                >
                  Signature
                  <span className="block font-mono text-[10px] font-normal text-studio-muted">
                    10–20 KB
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isFittingTarget}
                  onClick={() => void applyExamPreset("thumb")}
                  className="rounded-lg border border-indigo-200 bg-studio-surface px-2 py-2 text-center text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/70"
                >
                  Thumb / Scan
                  <span className="block font-mono text-[10px] font-normal text-studio-muted">
                    &lt; 100 KB
                  </span>
                </button>
              </div>
            </div>

            {/* Unit + DPI Changer */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-studio-ink">
                    Dimension Unit
                  </label>
                  <div className="grid grid-cols-4 rounded-xl border border-studio-border bg-studio-bg p-1">
                    {(["px", "cm", "mm", "inch"] as DimensionUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setUnit(u)}
                        className={[
                          "rounded-lg py-1.5 text-xs font-semibold transition",
                          unit === u
                            ? "bg-studio-surface text-indigo-700 shadow-sm dark:text-indigo-300"
                            : "text-studio-muted hover:text-studio-ink",
                        ].join(" ")}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="dpi-input" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                    DPI Changer (Metadata)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="dpi-input"
                      type="number"
                      min={72}
                      max={1200}
                      value={dpi}
                      onChange={(e) => handleDpiChange(Number(e.target.value))}
                      className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm font-mono text-studio-ink focus:border-indigo-500 focus:outline-none"
                    />
                    <select
                      aria-label="DPI preset"
                      value={[72, 96, 150, 300, 600].includes(dpi) ? String(dpi) : ""}
                      onChange={(e) => {
                        if (e.target.value) handleDpiChange(Number(e.target.value));
                      }}
                      className="rounded-xl border border-studio-border bg-studio-bg px-2 py-2 text-xs font-medium text-studio-ink focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">DPI</option>
                      <option value="72">72</option>
                      <option value="96">96</option>
                      <option value="150">150</option>
                      <option value="300">300</option>
                      <option value="600">600</option>
                    </select>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-studio-muted">
                <input
                  type="checkbox"
                  checked={keepPixelsOnDpiChange}
                  onChange={(e) => setKeepPixelsOnDpiChange(e.target.checked)}
                  className="rounded border-slate-300 accent-indigo-600"
                />
                <span>Keep pixel resolution unchanged when switching DPI (metadata-only)</span>
              </label>
            </div>

            {/* Width / Height */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-studio-ink">
                  Output Dimensions ({unit})
                </span>
                <button
                  type="button"
                  onClick={() => setLockAspect((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
                >
                  {lockAspect ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
                  {lockAspect ? "Aspect locked" : "Free aspect"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="width-input" className="mb-1 block text-[11px] font-medium text-studio-muted">
                    Width ({unit})
                  </label>
                  <input
                    id="width-input"
                    type="number"
                    step={unit === "px" ? 1 : 0.1}
                    min={unit === "px" ? 1 : 0.1}
                    value={fromPixels(widthPx, unit, dpi)}
                    onChange={(e) => updateWidthInUnit(Number.parseFloat(e.target.value))}
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm font-mono text-studio-ink focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="height-input" className="mb-1 block text-[11px] font-medium text-studio-muted">
                    Height ({unit})
                  </label>
                  <input
                    id="height-input"
                    type="number"
                    step={unit === "px" ? 1 : 0.1}
                    min={unit === "px" ? 1 : 0.1}
                    value={fromPixels(heightPx, unit, dpi)}
                    onChange={(e) => updateHeightInUnit(Number.parseFloat(e.target.value))}
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm font-mono text-studio-ink focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
              <p className="mt-1.5 text-[11px] font-mono text-studio-muted">
                {widthPx} × {heightPx} px • {fromPixels(widthPx, "cm", dpi)} ×{" "}
                {fromPixels(heightPx, "cm", dpi)} cm @ {dpi} DPI
              </p>
            </div>

            {/* Percentage Resize */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-studio-ink">
                  <Percent className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  Percentage Resize
                </span>
                <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  {scalePct}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={200}
                value={scalePct}
                onChange={(e) => applyScalePercent(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[25, 50, 75, 100, 150].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => applyScalePercent(pct)}
                    className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-xs font-semibold text-studio-ink hover:border-indigo-300 hover:bg-indigo-50 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/60"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            {/* Output Format & Quality */}
            <div className="space-y-3 border-t border-studio-border pt-4">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-studio-ink">Output Format</span>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(FORMAT_META) as OutputFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormat(fmt)}
                      className={[
                        "rounded-xl border py-2 text-xs font-bold transition",
                        format === fmt
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-studio-border bg-studio-surface text-studio-muted hover:text-studio-ink",
                      ].join(" ")}
                    >
                      {FORMAT_META[fmt].label}
                    </button>
                  ))}
                </div>
              </div>

              {format === "image/jpeg" && (
                <div className="flex items-center justify-between rounded-xl border border-studio-border bg-studio-bg px-3 py-2">
                  <span className="text-xs font-medium text-studio-muted">
                    Transparency matte fill (JPG)
                  </span>
                  <input
                    type="color"
                    aria-label="Transparency matte color"
                    value={matteColor}
                    onChange={(e) => setMatteColor(e.target.value)}
                    className="h-7 w-10 cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
                  />
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="quality-range" className="text-xs font-semibold text-studio-ink">
                    Compression Quality
                  </label>
                  <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300">
                    {FORMAT_META[format].supportsQuality ? `${quality}%` : "Lossless (PNG)"}
                  </span>
                </div>
                <input
                  id="quality-range"
                  type="range"
                  min={10}
                  max={100}
                  disabled={!FORMAT_META[format].supportsQuality}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-indigo-600 disabled:opacity-40"
                />
              </div>

              {/* Target KB / MB */}
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/40">
                <label htmlFor="target-kb" className="block text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                  Target Max File Size (KB / MB)
                </label>
                <div className="flex gap-2">
                  <input
                    id="target-kb"
                    type="number"
                    min={1}
                    step={targetUnit === "MB" ? 0.1 : 1}
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-24 rounded-lg border border-indigo-200 bg-studio-surface px-2.5 py-1.5 text-sm font-mono text-studio-ink focus:border-indigo-500 focus:outline-none dark:border-indigo-800"
                  />
                  <select
                    aria-label="Target size unit"
                    value={targetUnit}
                    onChange={(e) => setTargetUnit(e.target.value as TargetUnit)}
                    className="rounded-lg border border-indigo-200 bg-studio-surface px-2 py-1.5 text-xs font-bold text-studio-ink dark:border-indigo-800"
                  >
                    <option value="KB">KB</option>
                    <option value="MB">MB</option>
                  </select>
                  <button
                    type="button"
                    disabled={isFittingTarget}
                    onClick={() => void handleFitTargetSize()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {isFittingTarget ? "Fitting..." : "Hit Target"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SIZE_TARGETS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={isFittingTarget}
                      onClick={() => {
                        setTargetValue(String(chip.value));
                        setTargetUnit(chip.unit);
                        void handleFitTargetSize(chip.value, chip.unit);
                      }}
                      className="rounded-md border border-indigo-200 bg-studio-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-200 dark:hover:bg-indigo-900/50"
                    >
                      ≤ {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* DPI Metadata Note */}
            <div className="flex items-start gap-2 rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-studio-muted" />
              <p>
                <strong>DPI Metadata Note:</strong> Exported <strong>JPG</strong> and{" "}
                <strong>PNG</strong> files embed real JFIF/pHYs {dpi} DPI metadata tags without
                degrading image clarity when keeping pixels locked.
              </p>
            </div>
          </div>

          {/* Live Preview & Before/After */}
          <div className="space-y-4 lg:col-span-7">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                  Original Size
                </span>
                <p className="mt-1 font-mono text-lg font-bold text-studio-ink">
                  {formatBytes(sourceFile.size)}
                </p>
                <p className="font-mono text-xs text-studio-muted">
                  {naturalSize.w} × {naturalSize.h} px
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                  Output Size
                </span>
                <p className="mt-1 font-mono text-lg font-bold text-indigo-700 dark:text-indigo-300">
                  {outputBlob ? formatBytes(outputBlob.size) : "Computing..."}
                </p>
                <p className="font-mono text-xs text-studio-muted">
                  {widthPx} × {heightPx} px • {FORMAT_META[format].label}
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                  Size Difference
                </span>
                <p
                  className={[
                    "mt-1 font-mono text-lg font-bold",
                    sizeDeltaPct !== null && sizeDeltaPct <= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-amber-700 dark:text-amber-300",
                  ].join(" ")}
                >
                  {sizeDeltaPct === null
                    ? "—"
                    : sizeDeltaPct <= 0
                      ? `${Math.abs(sizeDeltaPct)}% smaller`
                      : `+${sizeDeltaPct}% larger`}
                </p>
                <p className="text-xs text-studio-muted">
                  {isProcessing ? "Updating preview..." : `${dpi} DPI tagged`}
                </p>
              </div>
            </div>

            {statusMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                {statusMessage}
              </div>
            )}
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {errorMessage}
              </div>
            )}

            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex items-center justify-between border-b border-studio-border px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                  Live Output Preview
                </span>
                <button
                  type="button"
                  disabled={!outputBlob || isProcessing}
                  onClick={handleDownload}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isProcessing ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download {FORMAT_META[format].label}
                </button>
              </div>
              <div className="checkerboard-bg flex min-h-[340px] items-center justify-center p-6">
                {outputUrl ? (
                  <img
                    src={outputUrl}
                    alt="Resized and compressed output preview"
                    className="max-h-[460px] w-auto rounded-lg border border-studio-border object-contain shadow-sm"
                  />
                ) : (
                  <p className="text-sm text-studio-muted">Rendering preview...</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
