"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileText, RotateCcw, RotateCw, ScanLine } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBlob,
  formatBytes,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";

type ScanFilter = "bw" | "magic" | "grayscale" | "original";

interface Point {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

const DEFAULT_QUAD: [Point, Point, Point, Point] = [
  { x: 0.05, y: 0.05 },
  { x: 0.95, y: 0.05 },
  { x: 0.95, y: 0.95 },
  { x: 0.05, y: 0.95 },
];

/**
 * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting
 * to find the 3x3 homography mapping destination (u, v) -> source (x, y).
 */
function solveHomography(
  dstPts: [number, number][],
  srcPts: [number, number][]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const [u, v] = dstPts[i];
    const [x, y] = srcPts[i];
    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) {
        pivot = row;
      }
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = Math.abs(A[col][col]) < 1e-10 ? 1e-10 : A[col][col];
    for (let j = col; j < n; j += 1) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j += 1) {
        A[row][j] -= factor * A[col][j];
      }
      b[row] -= factor * b[col];
    }
  }

  return [...b, 1];
}

function buildIntegralLuma(data: Uint8ClampedArray, w: number, h: number): Float64Array {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      rowSum += luma;
      integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)] + rowSum;
    }
  }
  return integral;
}

function boxMean(integral: Float64Array, w: number, h: number, x: number, y: number, r: number): number {
  const x0 = Math.max(0, x - r);
  const y0 = Math.max(0, y - r);
  const x1 = Math.min(w - 1, x + r);
  const y1 = Math.min(h - 1, y + r);
  const count = (x1 - x0 + 1) * (y1 - y0 + 1);
  const sum =
    integral[(y1 + 1) * (w + 1) + (x1 + 1)] -
    integral[y0 * (w + 1) + (x1 + 1)] -
    integral[(y1 + 1) * (w + 1) + x0] +
    integral[y0 * (w + 1) + x0];
  return sum / count;
}

export function ScanCleanupTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [rotatedPreviewUrl, setRotatedPreviewUrl] = useState<string | null>(null);
  const [workDims, setWorkDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const [quad, setQuad] = useState<[Point, Point, Point, Point]>(DEFAULT_QUAD);
  const [rotationQuarter, setRotationQuarter] = useState<number>(0);
  const [filter, setFilter] = useState<ScanFilter>("bw");
  const [sensitivity, setSensitivity] = useState<number>(14);
  const [contrast, setContrast] = useState<number>(1.25);

  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputDims, setOutputDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingCornerRef = useRef<number | null>(null);
  const urlsRef = useRef<{ src: string | null; rot: string | null; out: string | null }>({
    src: null,
    rot: null,
    out: null,
  });

  useEffect(() => {
    const u = urlsRef.current;
    return () => {
      if (u.src) URL.revokeObjectURL(u.src);
      if (u.rot) URL.revokeObjectURL(u.rot);
      if (u.out) URL.revokeObjectURL(u.out);
    };
  }, []);

  const handleFileSelect = (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    if (urlsRef.current.src) URL.revokeObjectURL(urlsRef.current.src);
    const url = URL.createObjectURL(file);
    urlsRef.current.src = url;
    setSourceFile(file);
    setSourceUrl(url);
    setRotationQuarter(0);
    setQuad(DEFAULT_QUAD);
    setErrorMessage(null);
  };

  // Build rotated working image preview whenever source or rotation changes
  useEffect(() => {
    if (!sourceUrl) return;
    let cancelled = false;

    const prepareRotated = async () => {
      const img = await loadImageElement(sourceUrl);
      if (cancelled) return;
      const rawW = img.naturalWidth || img.width;
      const rawH = img.naturalHeight || img.height;
      const scale = Math.min(1, 1600 / Math.max(rawW, rawH));
      const bw = Math.max(1, Math.round(rawW * scale));
      const bh = Math.max(1, Math.round(rawH * scale));

      const swapped = rotationQuarter % 2 === 1;
      const cw = swapped ? bh : bw;
      const ch = swapped ? bw : bh;

      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext("2d");
      if (!ctx) return;

      ctx.translate(cw / 2, ch / 2);
      ctx.rotate((rotationQuarter * Math.PI) / 2);
      ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);

      const blob = await canvasToBlob(c, "image/jpeg", 0.92);
      if (cancelled) return;
      const nextUrl = URL.createObjectURL(blob);
      if (urlsRef.current.rot) URL.revokeObjectURL(urlsRef.current.rot);
      urlsRef.current.rot = nextUrl;
      setRotatedPreviewUrl(nextUrl);
      setWorkDims({ w: cw, h: ch });
    };

    void prepareRotated();
    return () => {
      cancelled = true;
    };
  }, [rotationQuarter, sourceUrl]);

  const runPerspectiveAndFilter = useCallback(async () => {
    if (!isBrowser() || !rotatedPreviewUrl || workDims.w <= 0) return;
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const img = await loadImageElement(rotatedPreviewUrl);
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;

      const srcCanvas = document.createElement("canvas");
      srcCanvas.width = sw;
      srcCanvas.height = sh;
      const sCtx = srcCanvas.getContext("2d");
      if (!sCtx) throw new Error("Canvas context unavailable.");
      sCtx.drawImage(img, 0, 0, sw, sh);
      const srcData = sCtx.getImageData(0, 0, sw, sh).data;

      const srcPts: [number, number][] = quad.map((pt) => [pt.x * sw, pt.y * sh]);
      const topW = Math.hypot(srcPts[1][0] - srcPts[0][0], srcPts[1][1] - srcPts[0][1]);
      const botW = Math.hypot(srcPts[2][0] - srcPts[3][0], srcPts[2][1] - srcPts[3][1]);
      const leftH = Math.hypot(srcPts[3][0] - srcPts[0][0], srcPts[3][1] - srcPts[0][1]);
      const rightH = Math.hypot(srcPts[2][0] - srcPts[1][0], srcPts[2][1] - srcPts[1][1]);

      const estW = Math.max(80, Math.round((topW + botW) / 2));
      const estH = Math.max(80, Math.round((leftH + rightH) / 2));
      const scaleOut = Math.min(1, 1400 / Math.max(estW, estH));
      const dw = Math.max(80, Math.round(estW * scaleOut));
      const dh = Math.max(80, Math.round(estH * scaleOut));

      const dstPts: [number, number][] = [
        [0, 0],
        [dw - 1, 0],
        [dw - 1, dh - 1],
        [0, dh - 1],
      ];

      const H = solveHomography(dstPts, srcPts);
      const dstCanvas = document.createElement("canvas");
      dstCanvas.width = dw;
      dstCanvas.height = dh;
      const dCtx = dstCanvas.getContext("2d");
      if (!dCtx) throw new Error("Destination canvas unavailable.");

      const dstImgData = dCtx.createImageData(dw, dh);
      const dstData = dstImgData.data;

      // Projective warp with bilinear interpolation
      for (let v = 0; v < dh; v += 1) {
        for (let u = 0; u < dw; u += 1) {
          const denom = H[6] * u + H[7] * v + H[8];
          const sx = (H[0] * u + H[1] * v + H[2]) / denom;
          const sy = (H[3] * u + H[4] * v + H[5]) / denom;

          const x0 = Math.max(0, Math.min(sw - 2, Math.floor(sx)));
          const y0 = Math.max(0, Math.min(sh - 2, Math.floor(sy)));
          const fx = Math.max(0, Math.min(1, sx - x0));
          const fy = Math.max(0, Math.min(1, sy - y0));

          const i00 = (y0 * sw + x0) * 4;
          const i10 = (y0 * sw + (x0 + 1)) * 4;
          const i01 = ((y0 + 1) * sw + x0) * 4;
          const i11 = ((y0 + 1) * sw + (x0 + 1)) * 4;
          const outIdx = (v * dw + u) * 4;

          for (let c = 0; c < 3; c += 1) {
            const top = srcData[i00 + c] * (1 - fx) + srcData[i10 + c] * fx;
            const bot = srcData[i01 + c] * (1 - fx) + srcData[i11 + c] * fx;
            dstData[outIdx + c] = Math.round(top * (1 - fy) + bot * fy);
          }
          dstData[outIdx + 3] = 255;
        }
      }

      if (filter !== "original") {
        const integral = buildIntegralLuma(dstData, dw, dh);
        const radius = Math.max(12, Math.round(Math.min(dw, dh) * 0.035));

        for (let y = 0; y < dh; y += 1) {
          for (let x = 0; x < dw; x += 1) {
            const idx = (y * dw + x) * 4;
            const r = dstData[idx];
            const g = dstData[idx + 1];
            const b = dstData[idx + 2];
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            const localBg = Math.max(20, boxMean(integral, dw, dh, x, y, radius));

            if (filter === "bw") {
              const thresh = localBg - sensitivity;
              if (luma < thresh) {
                const darkVal = Math.max(0, Math.round(255 - (thresh - luma) * contrast * 7.5));
                dstData[idx] = darkVal;
                dstData[idx + 1] = darkVal;
                dstData[idx + 2] = darkVal;
              } else {
                dstData[idx] = 255;
                dstData[idx + 1] = 255;
                dstData[idx + 2] = 255;
              }
            } else if (filter === "grayscale") {
              const norm = Math.min(255, (luma / localBg) * 245);
              const stretched = Math.max(0, Math.min(255, (norm - 128) * contrast + 135));
              const vOut = Math.round(stretched);
              dstData[idx] = vOut;
              dstData[idx + 1] = vOut;
              dstData[idx + 2] = vOut;
            } else {
              // Magic Color: normalize uneven paper illumination while boosting color saturation/contrast
              const gain = Math.min(2.6, 246 / localBg);
              const nr = Math.min(255, r * gain);
              const ng = Math.min(255, g * gain);
              const nb = Math.min(255, b * gain);
              dstData[idx] = Math.max(0, Math.min(255, Math.round((nr - 128) * contrast + 132)));
              dstData[idx + 1] = Math.max(0, Math.min(255, Math.round((ng - 128) * contrast + 132)));
              dstData[idx + 2] = Math.max(0, Math.min(255, Math.round((nb - 128) * contrast + 132)));
            }
          }
        }
      }

      dCtx.putImageData(dstImgData, 0, 0);
      const outBlob = await canvasToBlob(dstCanvas, "image/jpeg", 0.92);
      const nextOutUrl = URL.createObjectURL(outBlob);
      if (urlsRef.current.out) URL.revokeObjectURL(urlsRef.current.out);
      urlsRef.current.out = nextOutUrl;
      setOutputBlob(outBlob);
      setOutputUrl(nextOutUrl);
      setOutputDims({ w: dw, h: dh });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to process scan.");
    } finally {
      setIsProcessing(false);
    }
  }, [contrast, filter, quad, rotatedPreviewUrl, sensitivity, workDims.w]);

  useEffect(() => {
    if (!rotatedPreviewUrl) return;
    const timer = window.setTimeout(() => {
      void runPerspectiveAndFilter();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [rotatedPreviewUrl, runPerspectiveAndFilter]);

  const handleCornerMove = (clientX: number, clientY: number) => {
    const cornerIdx = draggingCornerRef.current;
    const box = cropBoxRef.current;
    if (cornerIdx === null || !box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    setQuad((prev) => {
      const next: [Point, Point, Point, Point] = [...prev] as [Point, Point, Point, Point];
      next[cornerIdx] = { x: nx, y: ny };
      return next;
    });
  };

  const handleDownloadImage = async (mime: "image/jpeg" | "image/png") => {
    if (!outputUrl || !sourceFile) return;
    if (mime === "image/jpeg" && outputBlob) {
      downloadBlob(outputBlob, `${stripExtension(sourceFile.name)}-scan.jpg`);
      return;
    }
    const img = await loadImageElement(outputUrl);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const pngBlob = await canvasToBlob(c, "image/png");
    downloadBlob(pngBlob, `${stripExtension(sourceFile.name)}-scan.png`);
  };

  const handleDownloadPdf = async () => {
    if (!outputUrl || !sourceFile || outputDims.w <= 0) return;
    const { jsPDF } = await import("jspdf");
    const isLandscape = outputDims.w > outputDims.h;
    const doc = new jsPDF({
      orientation: isLandscape ? "landscape" : "portrait",
      unit: "mm",
      format: "a4",
    });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const margin = 8;
    const scale = Math.min((pw - margin * 2) / outputDims.w, (ph - margin * 2) / outputDims.h);
    const drawW = outputDims.w * scale;
    const drawH = outputDims.h * scale;
    doc.addImage(outputUrl, "JPEG", (pw - drawW) / 2, (ph - drawH) / 2, drawW, drawH);
    doc.save(`${stripExtension(sourceFile.name)}-scan.pdf`);
  };

  return (
    <div className="space-y-6">
      {!sourceFile ? (
        <FileDropzone
          accept="image/*"
          onFilesSelected={handleFileSelect}
          title="Drop a phone photo of a document to clean & straighten"
          subtitle="Drag 4 perspective corners to deskew crooked shots and apply Crisp B&W or Magic Color scan cleanup."
        />
      ) : (
        <div className="space-y-6">
          {/* Top Controls Bar */}
          <div className="grid gap-4 rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card lg:grid-cols-12 lg:items-center">
            <div className="flex flex-wrap items-center gap-2 lg:col-span-5">
              {(
                [
                  { id: "bw", label: "Crisp B&W" },
                  { id: "magic", label: "Magic Color" },
                  { id: "grayscale", label: "Clean Gray" },
                  { id: "original", label: "Deskew Only" },
                ] as { id: ScanFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={[
                    "rounded-xl border px-3 py-2 text-xs font-bold transition",
                    filter === f.id
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                      : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink",
                  ].join(" ")}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4 lg:col-span-4">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="font-semibold text-studio-ink">B&amp;W Threshold</span>
                  <span className="font-mono">{sensitivity}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={36}
                  disabled={filter !== "bw"}
                  value={sensitivity}
                  onChange={(e) => setSensitivity(Number(e.target.value))}
                  className="w-full accent-indigo-600 disabled:opacity-40"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="font-semibold text-studio-ink">Contrast Boost</span>
                  <span className="font-mono">{contrast.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.2}
                  step={0.05}
                  disabled={filter === "original"}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-indigo-600 disabled:opacity-40"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 lg:col-span-3">
              <button
                type="button"
                onClick={() => setRotationQuarter((r) => (r + 1) % 4)}
                className="inline-flex items-center gap-1 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-elevated"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => setQuad(DEFAULT_QUAD)}
                className="inline-flex items-center gap-1 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-elevated"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <label className="cursor-pointer rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                New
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

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {/* Side-by-side Perspective Crop + Cleaned Output */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Perspective Crop Source */}
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex items-center justify-between border-b border-studio-border px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-studio-muted">
                  <ScanLine className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  1. Drag 4 Document Corners
                </span>
                <span className="font-mono text-[11px] text-studio-muted">
                  {workDims.w}×{workDims.h}px
                </span>
              </div>
              <div className="flex min-h-[380px] items-center justify-center bg-studio-bg p-5">
                {rotatedPreviewUrl && (
                  <div
                    ref={cropBoxRef}
                    onPointerMove={(e) => handleCornerMove(e.clientX, e.clientY)}
                    onPointerUp={() => {
                      draggingCornerRef.current = null;
                    }}
                    onPointerCancel={() => {
                      draggingCornerRef.current = null;
                    }}
                    className="relative inline-block touch-none select-none"
                  >
                    <img
                      src={rotatedPreviewUrl}
                      alt="Document crop source"
                      draggable={false}
                      className="block max-h-[460px] w-auto rounded border border-studio-border"
                    />
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <polygon
                        points={quad.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
                        fill="rgba(79, 70, 229, 0.14)"
                        stroke="#4F46E5"
                        strokeWidth="0.7"
                      />
                    </svg>
                    {quad.map((pt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`Drag corner ${idx + 1}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          draggingCornerRef.current = idx;
                          cropBoxRef.current?.setPointerCapture(e.pointerId);
                        }}
                        style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                        className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-indigo-600 shadow-md active:cursor-grabbing"
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Cleaned Scan Output */}
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-studio-border px-4 py-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                    2. Cleaned Scan Preview
                  </span>
                  <p className="font-mono text-[11px] text-studio-muted">
                    {outputDims.w}×{outputDims.h}px •{" "}
                    {outputBlob ? formatBytes(outputBlob.size) : "..."}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!outputUrl || isProcessing}
                    onClick={() => void handleDownloadImage("image/jpeg")}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    JPG
                  </button>
                  <button
                    type="button"
                    disabled={!outputUrl || isProcessing}
                    onClick={() => void handleDownloadImage("image/png")}
                    className="inline-flex items-center gap-1 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
                  >
                    PNG
                  </button>
                  <button
                    type="button"
                    disabled={!outputUrl || isProcessing}
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    A4 PDF
                  </button>
                </div>
              </div>
              <div className="flex min-h-[380px] items-center justify-center bg-studio-bg p-5">
                {outputUrl ? (
                  <img
                    src={outputUrl}
                    alt="Cleaned scan output"
                    className="max-h-[460px] w-auto rounded border border-studio-border bg-white object-contain shadow-sm"
                  />
                ) : (
                  <p className="text-sm text-studio-muted">
                    {isProcessing ? "Straightening & cleaning scan..." : "Processing..."}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
