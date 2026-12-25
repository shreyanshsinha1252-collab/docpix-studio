"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crop, Download, RotateCw, Sparkles } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBlob,
  formatBytes,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";

type InkMode = "original" | "black" | "blue" | "navy";
type BgMode = "transparent" | "white";
type OutMime = "image/png" | "image/jpeg";

const INK_COLOR_RGB: Record<Exclude<InkMode, "original">, [number, number, number]> = {
  black: [10, 10, 10],
  blue: [29, 78, 216],
  navy: [15, 23, 42],
};

function computeLocalMeanLuminance(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const integral = new Float64Array((w + 1) * (h + 1));
  const lum = new Float32Array(w * h);

  for (let y = 0; y < h; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const v = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      lum[y * w + x] = v;
      rowSum += v;
      integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)] + rowSum;
    }
  }

  const means = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * (w + 1) + (x1 + 1)] -
        integral[y0 * (w + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (w + 1) + x0] +
        integral[y0 * (w + 1) + x0];
      means[y * w + x] = sum / count;
    }
  }
  return means;
}

export function SignatureEnhancerTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);

  const [thresholdOffset, setThresholdOffset] = useState<number>(16);
  const [inkBoost, setInkBoost] = useState<number>(1.65);
  const [inkMode, setInkMode] = useState<InkMode>("black");
  const [bgMode, setBgMode] = useState<BgMode>("transparent");
  const [autoCrop, setAutoCrop] = useState<boolean>(true);
  const [cropPadding, setCropPadding] = useState<number>(16);
  const [rotationQuarter, setRotationQuarter] = useState<number>(0);

  const [outputFormat, setOutputFormat] = useState<OutMime>("image/png");
  const [quality, setQuality] = useState<number>(90);
  const [targetKb, setTargetKb] = useState<string>("20");

  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputDims, setOutputDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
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

  const handleFileSelect = (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    const url = URL.createObjectURL(file);
    sourceUrlRef.current = url;
    setSourceFile(file);
    setSourceUrl(url);
    setRotationQuarter(0);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const renderEnhancedSignature = useCallback(
    async (
      outFmt: OutMime,
      outQ: number,
      maxScaleFactor = 1
    ): Promise<{ blob: Blob; w: number; h: number }> => {
      if (!isBrowser() || !sourceUrl) {
        throw new Error("No signature image loaded.");
      }

      const img = await loadImageElement(sourceUrl);
      const rawW = img.naturalWidth || img.width;
      const rawH = img.naturalHeight || img.height;
      const maxDim = Math.round(1400 * maxScaleFactor);
      const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
      const baseW = Math.max(1, Math.round(rawW * scale));
      const baseH = Math.max(1, Math.round(rawH * scale));

      const rotated = rotationQuarter % 2 === 1;
      const workW = rotated ? baseH : baseW;
      const workH = rotated ? baseW : baseH;

      const workCanvas = document.createElement("canvas");
      workCanvas.width = workW;
      workCanvas.height = workH;
      const wCtx = workCanvas.getContext("2d");
      if (!wCtx) throw new Error("Canvas context unavailable.");

      wCtx.fillStyle = "#FFFFFF";
      wCtx.fillRect(0, 0, workW, workH);
      wCtx.save();
      wCtx.translate(workW / 2, workH / 2);
      wCtx.rotate((rotationQuarter * Math.PI) / 2);
      wCtx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
      wCtx.restore();

      const imgData = wCtx.getImageData(0, 0, workW, workH);
      const data = imgData.data;
      const radius = Math.max(10, Math.round(Math.min(workW, workH) * 0.04));
      const localMeans = computeLocalMeanLuminance(data, workW, workH, radius);

      let minX = workW;
      let minY = workH;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < workH; y += 1) {
        for (let x = 0; x < workW; x += 1) {
          const p = y * workW + x;
          const idx = p * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          const localThreshold = localMeans[p] - thresholdOffset;

          // Difference below local paper luminance determines ink strength
          const diff = localThreshold - lum;
          if (diff <= 0) {
            if (bgMode === "transparent" && outFmt === "image/png") {
              data[idx + 3] = 0;
            } else {
              data[idx] = 255;
              data[idx + 1] = 255;
              data[idx + 2] = 255;
              data[idx + 3] = 255;
            }
          } else {
            const strength = Math.min(1, (diff / 34) * inkBoost);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;

            let targetR = data[idx];
            let targetG = data[idx + 1];
            let targetB = data[idx + 2];

            if (inkMode === "original") {
              const darken = Math.max(0.25, 1 - strength * 0.55);
              targetR = Math.round(targetR * darken);
              targetG = Math.round(targetG * darken);
              targetB = Math.round(targetB * darken);
            } else {
              [targetR, targetG, targetB] = INK_COLOR_RGB[inkMode];
            }

            if (bgMode === "transparent" && outFmt === "image/png") {
              data[idx] = targetR;
              data[idx + 1] = targetG;
              data[idx + 2] = targetB;
              data[idx + 3] = Math.round(strength * 255);
            } else {
              data[idx] = Math.round(255 * (1 - strength) + targetR * strength);
              data[idx + 1] = Math.round(255 * (1 - strength) + targetG * strength);
              data[idx + 2] = Math.round(255 * (1 - strength) + targetB * strength);
              data[idx + 3] = 255;
            }
          }
        }
      }

      wCtx.putImageData(imgData, 0, 0);

      let outCanvas = workCanvas;
      if (autoCrop && maxX >= minX && maxY >= minY) {
        const cx0 = Math.max(0, minX - cropPadding);
        const cy0 = Math.max(0, minY - cropPadding);
        const cx1 = Math.min(workW, maxX + cropPadding + 1);
        const cy1 = Math.min(workH, maxY + cropPadding + 1);
        const cw = Math.max(16, cx1 - cx0);
        const ch = Math.max(16, cy1 - cy0);

        const cropped = document.createElement("canvas");
        cropped.width = cw;
        cropped.height = ch;
        const cCtx = cropped.getContext("2d");
        if (cCtx) {
          cCtx.drawImage(workCanvas, cx0, cy0, cw, ch, 0, 0, cw, ch);
          outCanvas = cropped;
        }
      }

      const blob = await canvasToBlob(
        outCanvas,
        outFmt,
        outFmt === "image/jpeg" ? outQ / 100 : undefined
      );
      return { blob, w: outCanvas.width, h: outCanvas.height };
    },
    [autoCrop, bgMode, cropPadding, inkBoost, inkMode, rotationQuarter, sourceUrl, thresholdOffset]
  );

  useEffect(() => {
    if (!sourceUrl) return;
    let cancelled = false;
    setIsProcessing(true);

    const timer = window.setTimeout(async () => {
      try {
        const effectiveFmt: OutMime = bgMode === "transparent" ? "image/png" : outputFormat;
        const res = await renderEnhancedSignature(effectiveFmt, quality, 1);
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(res.blob);
        if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
        outputUrlRef.current = nextUrl;
        setOutputBlob(res.blob);
        setOutputUrl(nextUrl);
        setOutputDims({ w: res.w, h: res.h });
        setErrorMessage(null);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to clean signature.");
        }
      } finally {
        if (!cancelled) setIsProcessing(false);
      }
    }, 100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bgMode, outputFormat, quality, renderEnhancedSignature, sourceUrl]);

  const handleHitTargetKb = async () => {
    if (!sourceUrl) return;
    const kb = Number.parseFloat(targetKb);
    if (!Number.isFinite(kb) || kb < 3) {
      setErrorMessage("Enter a target size of at least 3 KB.");
      return;
    }

    const maxBytes = kb * 1024;
    setIsProcessing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const targetFmt: OutMime = bgMode === "transparent" ? "image/png" : "image/jpeg";
      if (bgMode !== "transparent") {
        setOutputFormat("image/jpeg");
      }

      let scale = 1;
      let q = 88;
      let attempt = await renderEnhancedSignature(targetFmt, q, scale);

      while (attempt.blob.size > maxBytes && (q > 24 || scale > 0.2)) {
        if (targetFmt === "image/jpeg" && q > 28) {
          q = Math.max(24, q - 16);
        } else {
          scale = Math.max(0.2, scale * 0.72);
        }
        attempt = await renderEnhancedSignature(targetFmt, q, scale);
      }

      if (targetFmt === "image/jpeg") setQuality(q);
      const nextUrl = URL.createObjectURL(attempt.blob);
      if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
      outputUrlRef.current = nextUrl;
      setOutputBlob(attempt.blob);
      setOutputUrl(nextUrl);
      setOutputDims({ w: attempt.w, h: attempt.h });
      setStatusMessage(
        `Export ready at ${attempt.w}×${attempt.h}px (${formatBytes(attempt.blob.size)}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not fit target KB.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!outputBlob || !sourceFile) return;
    const ext = bgMode === "transparent" || outputFormat === "image/png" ? "png" : "jpg";
    downloadBlob(outputBlob, `${stripExtension(sourceFile.name)}-signature.${ext}`);
  };

  return (
    <div className="space-y-6">
      {!sourceFile ? (
        <FileDropzone
          accept="image/*"
          onFilesSelected={handleFileSelect}
          title="Drop a photo of your signature on paper"
          subtitle="Automatically removes grey/shadowed paper background to pure white or transparent PNG, darkens ink, tight-crops, and fits exam KB limits."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{sourceFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  Original: {formatBytes(sourceFile.size)} →{" "}
                  {outputBlob ? formatBytes(outputBlob.size) : "..."}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotationQuarter((r) => (r + 1) % 4)}
                  title="Rotate 90°"
                  className="rounded-lg border border-studio-border bg-studio-bg p-2 text-studio-ink hover:bg-studio-elevated"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                  Change
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      if (e.target.files) handleFileSelect(Array.from(e.target.files));
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {/* Background Output */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-studio-ink">
                Background Removal Mode
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBgMode("transparent");
                    setOutputFormat("image/png");
                  }}
                  className={[
                    "rounded-xl border py-2 text-xs font-bold transition",
                    bgMode === "transparent"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                      : "border-studio-border bg-studio-surface text-studio-muted",
                  ].join(" ")}
                >
                  Transparent PNG
                </button>
                <button
                  type="button"
                  onClick={() => setBgMode("white")}
                  className={[
                    "rounded-xl border py-2 text-xs font-bold transition",
                    bgMode === "white"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                      : "border-studio-border bg-studio-surface text-studio-muted",
                  ].join(" ")}
                >
                  Pure White Paper
                </button>
              </div>
            </div>

            {/* Ink Color */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-studio-ink">
                Ink Color &amp; Darkening
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: "black" as InkMode, label: "Black" },
                  { id: "blue" as InkMode, label: "Blue" },
                  { id: "navy" as InkMode, label: "Navy" },
                  { id: "original" as InkMode, label: "Original" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInkMode(opt.id)}
                    className={[
                      "rounded-xl border py-2 text-xs font-bold transition",
                      inkMode === opt.id
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                        : "border-studio-border bg-studio-surface text-studio-muted",
                    ].join(" ")}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-3 rounded-xl border border-studio-border bg-studio-bg p-3.5">
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-semibold text-studio-ink">Paper Cleanup Sensitivity</span>
                  <span className="font-mono font-bold">{thresholdOffset}</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={45}
                  value={thresholdOffset}
                  onChange={(e) => setThresholdOffset(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-semibold text-studio-ink">Ink Boldness</span>
                  <span className="font-mono font-bold">{inkBoost.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={3}
                  step={0.05}
                  value={inkBoost}
                  onChange={(e) => setInkBoost(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            {/* Auto Tight Crop */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-studio-ink">
                  <input
                    type="checkbox"
                    checked={autoCrop}
                    onChange={(e) => setAutoCrop(e.target.checked)}
                    className="rounded border-slate-300 accent-indigo-600"
                  />
                  <Crop className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  Auto-crop tightly around signature
                </label>
                {autoCrop && (
                  <span className="font-mono text-[11px] text-studio-muted">
                    Pad: {cropPadding}px
                  </span>
                )}
              </div>
              {autoCrop && (
                <input
                  type="range"
                  min={0}
                  max={48}
                  value={cropPadding}
                  onChange={(e) => setCropPadding(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              )}
            </div>

            {/* Target KB Fit */}
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/40">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-indigo-950 dark:text-indigo-200">
                  Fit Under Target Size (KB)
                </span>
                {bgMode === "white" && (
                  <select
                    aria-label="Output format"
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value as OutMime)}
                    className="rounded border border-indigo-200 bg-studio-surface px-2 py-0.5 text-[11px] font-bold text-studio-ink dark:border-indigo-800"
                  >
                    <option value="image/png">PNG</option>
                    <option value="image/jpeg">JPG</option>
                  </select>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={3}
                  value={targetKb}
                  onChange={(e) => setTargetKb(e.target.value)}
                  className="w-24 rounded-lg border border-indigo-200 bg-studio-surface px-2.5 py-1.5 font-mono text-sm text-studio-ink dark:border-indigo-800"
                />
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleHitTargetKb()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Fit ≤ {targetKb} KB
                </button>
              </div>
              <div className="flex gap-1.5">
                {[10, 20, 50].map((kb) => (
                  <button
                    key={kb}
                    type="button"
                    onClick={() => setTargetKb(String(kb))}
                    className="rounded border border-indigo-200 bg-studio-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-800 dark:border-indigo-800 dark:text-indigo-200"
                  >
                    {kb} KB
                  </button>
                ))}
              </div>
            </div>

            {statusMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                {statusMessage}
              </div>
            )}
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {errorMessage}
              </div>
            )}
          </div>

          {/* Preview */}
          <div className="space-y-4 lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex items-center justify-between border-b border-studio-border px-4 py-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                    Cleaned Signature Preview
                  </span>
                  <p className="font-mono text-[11px] text-studio-muted">
                    {outputDims.w} × {outputDims.h} px •{" "}
                    {outputBlob ? formatBytes(outputBlob.size) : "..."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!outputBlob || isProcessing}
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {bgMode === "transparent" || outputFormat === "image/png" ? "PNG" : "JPG"}
                </button>
              </div>
              <div className="checkerboard-bg flex min-h-[360px] items-center justify-center p-8">
                {outputUrl ? (
                  <img
                    src={outputUrl}
                    alt="Cleaned signature preview"
                    className="max-h-[340px] w-auto rounded border border-studio-border object-contain shadow-sm"
                  />
                ) : (
                  <p className="text-sm text-studio-muted">Cleaning signature...</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
