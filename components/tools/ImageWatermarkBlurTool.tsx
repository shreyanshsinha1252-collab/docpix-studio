"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Brush, Download, EyeOff, Square, Stamp, Trash2, Undo2 } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBlob,
  formatBytes,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";

type ActionMode = "blur-brush" | "pixelate-box" | "solid-redact" | "watermark";
type WatermarkSourceType = "text" | "logo";
type WatermarkPlacement = "center" | "tile" | "bottom-right" | "top-left";
type ExportFormat = "image/png" | "image/jpeg" | "image/webp";

interface BlurBrushOp {
  id: string;
  kind: "blur-brush";
  points: { x: number; y: number }[];
  radiusNorm: number;
  strengthPx: number;
}

interface BoxOp {
  id: string;
  kind: "pixelate-box" | "solid-redact";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  pixelSize: number;
}

type RedactOp = BlurBrushOp | BoxOp;

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ImageWatermarkBlurTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const [mode, setMode] = useState<ActionMode>("blur-brush");
  const [ops, setOps] = useState<RedactOp[]>([]);
  const [brushSize, setBrushSize] = useState<number>(28);
  const [blurStrength, setBlurStrength] = useState<number>(14);
  const [redactColor, setRedactColor] = useState<string>("#000000");

  // Watermark settings
  const [enableWatermark, setEnableWatermark] = useState<boolean>(true);
  const [wmType, setWmType] = useState<WatermarkSourceType>("text");
  const [wmText, setWmText] = useState<string>("CONFIDENTIAL • DO NOT SHARE");
  const [wmFontSize, setWmFontSize] = useState<number>(36);
  const [wmColor, setWmColor] = useState<string>("#dc2626");
  const [wmOpacity, setWmOpacity] = useState<number>(0.32);
  const [wmRotation, setWmRotation] = useState<number>(-30);
  const [wmPlacement, setWmPlacement] = useState<WatermarkPlacement>("tile");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoName, setLogoName] = useState<string | null>(null);
  const [logoWidthPct, setLogoWidthPct] = useState<number>(22);

  const [exportFormat, setExportFormat] = useState<ExportFormat>("image/png");
  const [draftBox, setDraftBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draftBrush, setDraftBrush] = useState<{ x: number; y: number }[] | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const urlsRef = useRef<{ src: string | null; logo: string | null }>({ src: null, logo: null });

  useEffect(() => {
    const u = urlsRef.current;
    return () => {
      if (u.src) URL.revokeObjectURL(u.src);
      if (u.logo) URL.revokeObjectURL(u.logo);
    };
  }, []);

  const handleFileSelect = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    if (urlsRef.current.src) URL.revokeObjectURL(urlsRef.current.src);
    const url = URL.createObjectURL(file);
    urlsRef.current.src = url;
    const img = await loadImageElement(url);
    setSourceFile(file);
    setSourceUrl(url);
    setImgSize({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    setOps([]);
    setExportFormat(file.type === "image/jpeg" ? "image/jpeg" : "image/png");
  };

  const handleLogoSelect = (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    if (urlsRef.current.logo) URL.revokeObjectURL(urlsRef.current.logo);
    const url = URL.createObjectURL(file);
    urlsRef.current.logo = url;
    setLogoUrl(url);
    setLogoName(file.name);
  };

  const renderCompositeToCanvas = useCallback(
    async (
      targetCanvas: HTMLCanvasElement,
      maxDimension: number,
      includeDraft: boolean
    ): Promise<void> => {
      if (!sourceUrl) return;
      const srcImg = await loadImageElement(sourceUrl);
      const rawW = srcImg.naturalWidth || srcImg.width;
      const rawH = srcImg.naturalHeight || srcImg.height;
      const scale = Math.min(1, maxDimension / Math.max(rawW, rawH));
      const cw = Math.max(1, Math.round(rawW * scale));
      const ch = Math.max(1, Math.round(rawH * scale));

      targetCanvas.width = cw;
      targetCanvas.height = ch;
      const ctx = targetCanvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(srcImg, 0, 0, cw, ch);

      const activeOps: RedactOp[] = [...ops];
      if (includeDraft && draftBrush && draftBrush.length >= 1) {
        activeOps.push({
          id: "draft",
          kind: "blur-brush",
          points: draftBrush,
          radiusNorm: brushSize / 800,
          strengthPx: blurStrength,
        });
      }

      // Prepare blurred layer only if any blur-brush op exists
      const hasBrush = activeOps.some((o) => o.kind === "blur-brush");
      let blurredCanvas: HTMLCanvasElement | null = null;
      if (hasBrush) {
        blurredCanvas = document.createElement("canvas");
        blurredCanvas.width = cw;
        blurredCanvas.height = ch;
        const bCtx = blurredCanvas.getContext("2d");
        if (bCtx) {
          bCtx.filter = `blur(${Math.max(4, Math.round(blurStrength * scale * 1.4))}px)`;
          bCtx.drawImage(srcImg, 0, 0, cw, ch);
        }
      }

      for (const op of activeOps) {
        if (op.kind === "blur-brush" && blurredCanvas) {
          const strokePx = Math.max(8, op.radiusNorm * Math.max(cw, ch) * 2);
          const mask = document.createElement("canvas");
          mask.width = cw;
          mask.height = ch;
          const mCtx = mask.getContext("2d");
          if (mCtx) {
            mCtx.lineCap = "round";
            mCtx.lineJoin = "round";
            mCtx.strokeStyle = "#000000";
            mCtx.lineWidth = strokePx;
            mCtx.beginPath();
            mCtx.moveTo(op.points[0].x * cw, op.points[0].y * ch);
            for (let i = 1; i < op.points.length; i += 1) {
              mCtx.lineTo(op.points[i].x * cw, op.points[i].y * ch);
            }
            if (op.points.length === 1) {
              mCtx.lineTo(op.points[0].x * cw + 0.1, op.points[0].y * ch + 0.1);
            }
            mCtx.stroke();

            mCtx.globalCompositeOperation = "source-in";
            mCtx.drawImage(blurredCanvas, 0, 0);
            ctx.drawImage(mask, 0, 0);
          }
        } else if (op.kind === "solid-redact") {
          ctx.fillStyle = op.color;
          ctx.fillRect(op.x * cw, op.y * ch, op.w * cw, op.h * ch);
        } else if (op.kind === "pixelate-box") {
          const bx = Math.max(0, Math.floor(op.x * cw));
          const by = Math.max(0, Math.floor(op.y * ch));
          const bw = Math.max(4, Math.round(op.w * cw));
          const bh = Math.max(4, Math.round(op.h * ch));
          const blockPx = Math.max(4, Math.round(op.pixelSize * (cw / 800)));
          const tinyW = Math.max(1, Math.round(bw / blockPx));
          const tinyH = Math.max(1, Math.round(bh / blockPx));

          const tiny = document.createElement("canvas");
          tiny.width = tinyW;
          tiny.height = tinyH;
          const tCtx = tiny.getContext("2d");
          if (tCtx) {
            tCtx.drawImage(targetCanvas, bx, by, bw, bh, 0, 0, tinyW, tinyH);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(tiny, 0, 0, tinyW, tinyH, bx, by, bw, bh);
            ctx.restore();
          }
        }
      }

      if (includeDraft && draftBox) {
        ctx.save();
        ctx.strokeStyle = "#4F46E5";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(draftBox.x * cw, draftBox.y * ch, draftBox.w * cw, draftBox.h * ch);
        ctx.restore();
      }

      // Apply Watermark
      if (enableWatermark) {
        ctx.save();
        ctx.globalAlpha = wmOpacity;

        if (wmType === "text" && wmText.trim()) {
          const scaledFont = Math.max(12, Math.round((wmFontSize / 800) * cw));
          ctx.fillStyle = wmColor;
          ctx.font = `700 ${scaledFont}px sans-serif`;
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";

          if (wmPlacement === "center") {
            ctx.translate(cw / 2, ch / 2);
            ctx.rotate((wmRotation * Math.PI) / 180);
            ctx.fillText(wmText, 0, 0);
          } else if (wmPlacement === "bottom-right") {
            ctx.textAlign = "right";
            ctx.fillText(wmText, cw - scaledFont * 0.6, ch - scaledFont * 0.8);
          } else if (wmPlacement === "top-left") {
            ctx.textAlign = "left";
            ctx.fillText(wmText, scaledFont * 0.6, scaledFont * 0.9);
          } else {
            const textW = ctx.measureText(wmText).width;
            const stepX = Math.max(120, textW + scaledFont * 2);
            const stepY = Math.max(90, scaledFont * 3.5);
            for (let y = 0; y <= ch + stepY; y += stepY) {
              for (let x = 0; x <= cw + stepX; x += stepX) {
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate((wmRotation * Math.PI) / 180);
                ctx.fillText(wmText, 0, 0);
                ctx.restore();
              }
            }
          }
        } else if (wmType === "logo" && logoUrl) {
          const logoImg = await loadImageElement(logoUrl);
          const drawW = (cw * logoWidthPct) / 100;
          const drawH = (logoImg.height / Math.max(1, logoImg.width)) * drawW;

          if (wmPlacement === "center") {
            ctx.drawImage(logoImg, (cw - drawW) / 2, (ch - drawH) / 2, drawW, drawH);
          } else if (wmPlacement === "bottom-right") {
            ctx.drawImage(logoImg, cw - drawW - 18, ch - drawH - 18, drawW, drawH);
          } else if (wmPlacement === "top-left") {
            ctx.drawImage(logoImg, 18, 18, drawW, drawH);
          } else {
            const stepX = drawW + 48;
            const stepY = drawH + 48;
            for (let y = 18; y < ch; y += stepY) {
              for (let x = 18; x < cw; x += stepX) {
                ctx.drawImage(logoImg, x, y, drawW, drawH);
              }
            }
          }
        }
        ctx.restore();
      }
    },
    [
      blurStrength,
      brushSize,
      draftBox,
      draftBrush,
      enableWatermark,
      logoUrl,
      logoWidthPct,
      ops,
      sourceUrl,
      wmColor,
      wmFontSize,
      wmOpacity,
      wmPlacement,
      wmRotation,
      wmText,
      wmType,
    ]
  );

  useEffect(() => {
    if (!sourceUrl || !previewCanvasRef.current) return;
    void renderCompositeToCanvas(previewCanvasRef.current, 1000, true);
  }, [renderCompositeToCanvas, sourceUrl]);

  const getNormCoords = (clientX: number, clientY: number) => {
    const c = previewCanvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const rect = c.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === "watermark") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getNormCoords(e.clientX, e.clientY);
    dragOriginRef.current = pos;

    if (mode === "blur-brush") {
      setDraftBrush([pos]);
    } else {
      setDraftBox({ x: pos.x, y: pos.y, w: 0, h: 0 });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragOriginRef.current) return;
    const pos = getNormCoords(e.clientX, e.clientY);
    if (mode === "blur-brush") {
      setDraftBrush((prev) => (prev ? [...prev, pos] : [pos]));
    } else if (mode === "pixelate-box" || mode === "solid-redact") {
      const origin = dragOriginRef.current;
      setDraftBox({
        x: Math.min(origin.x, pos.x),
        y: Math.min(origin.y, pos.y),
        w: Math.abs(pos.x - origin.x),
        h: Math.abs(pos.y - origin.y),
      });
    }
  };

  const handlePointerUp = () => {
    if (!dragOriginRef.current) return;
    if (mode === "blur-brush" && draftBrush && draftBrush.length >= 1) {
      setOps((prev) => [
        ...prev,
        {
          id: uid(),
          kind: "blur-brush",
          points: draftBrush,
          radiusNorm: brushSize / 800,
          strengthPx: blurStrength,
        },
      ]);
    } else if (
      (mode === "pixelate-box" || mode === "solid-redact") &&
      draftBox &&
      draftBox.w > 0.01 &&
      draftBox.h > 0.01
    ) {
      setOps((prev) => [
        ...prev,
        {
          id: uid(),
          kind: mode,
          x: draftBox.x,
          y: draftBox.y,
          w: draftBox.w,
          h: draftBox.h,
          color: redactColor,
          pixelSize: Math.max(8, blurStrength),
        },
      ]);
    }
    dragOriginRef.current = null;
    setDraftBrush(null);
    setDraftBox(null);
  };

  const handleExport = async () => {
    if (!isBrowser() || !sourceFile) return;
    setIsExporting(true);
    try {
      const fullCanvas = document.createElement("canvas");
      await renderCompositeToCanvas(fullCanvas, 6000, false);
      const blob = await canvasToBlob(
        fullCanvas,
        exportFormat,
        exportFormat === "image/png" ? undefined : 0.92
      );
      const ext = exportFormat === "image/png" ? "png" : exportFormat === "image/jpeg" ? "jpg" : "webp";
      downloadBlob(blob, `${stripExtension(sourceFile.name)}-protected.${ext}`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {!sourceFile ? (
        <FileDropzone
          accept="image/*"
          onFilesSelected={(files) => void handleFileSelect(files)}
          title="Drop an image to watermark or blur/redact sensitive info"
          subtitle="Use the Blur Brush or Pixelate/Redact boxes to hide Aadhaar/phone numbers, and add custom text or logo watermarks."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{sourceFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {imgSize.w} × {imgSize.h} px • {formatBytes(sourceFile.size)}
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

            {/* Blur / Redact Tool Mode */}
            <div className="space-y-3">
              <span className="block text-xs font-bold text-studio-ink">
                1. Hide / Blur Sensitive Areas (Aadhaar, PAN, Phone)
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
                {[
                  { id: "blur-brush" as ActionMode, label: "Blur Brush", icon: Brush },
                  { id: "pixelate-box" as ActionMode, label: "Pixelate Box", icon: EyeOff },
                  { id: "solid-redact" as ActionMode, label: "Solid Cover", icon: Square },
                  { id: "watermark" as ActionMode, label: "Watermark Only", icon: Stamp },
                ].map((tool) => {
                  const Icon = tool.icon;
                  const active = mode === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => setMode(tool.id)}
                      className={[
                        "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition",
                        active
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink",
                      ].join(" ")}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tool.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-studio-border bg-studio-bg p-3">
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="font-semibold text-studio-ink">Brush Size</span>
                    <span className="font-mono">{brushSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="font-semibold text-studio-ink">Blur / Pixelate</span>
                    <span className="font-mono">{blurStrength}</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={30}
                    value={blurStrength}
                    onChange={(e) => setBlurStrength(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>

              {mode === "solid-redact" && (
                <div className="flex items-center justify-between rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs">
                  <span className="font-medium text-studio-muted">Cover Box Color</span>
                  <input
                    type="color"
                    value={redactColor}
                    onChange={(e) => setRedactColor(e.target.value)}
                    className="h-7 w-10 cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
                  />
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={ops.length === 0}
                  onClick={() => setOps((prev) => prev.slice(0, -1))}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-studio-border bg-studio-bg py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo ({ops.length})
                </button>
                <button
                  type="button"
                  disabled={ops.length === 0}
                  onClick={() => setOps([])}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
            </div>

            {/* Watermark Controls */}
            <div className="space-y-3 border-t border-studio-border pt-4">
              <label className="flex items-center justify-between text-xs font-bold text-studio-ink">
                <span>2. Image Watermark</span>
                <input
                  type="checkbox"
                  checked={enableWatermark}
                  onChange={(e) => setEnableWatermark(e.target.checked)}
                  className="rounded border-slate-300 accent-indigo-600"
                />
              </label>

              {enableWatermark && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 rounded-xl border border-studio-border bg-studio-bg p-1">
                    <button
                      type="button"
                      onClick={() => setWmType("text")}
                      className={[
                        "rounded-lg py-1.5 text-xs font-bold",
                        wmType === "text"
                          ? "bg-studio-surface text-indigo-700 shadow-sm dark:text-indigo-300"
                          : "text-studio-muted",
                      ].join(" ")}
                    >
                      Text Stamp
                    </button>
                    <button
                      type="button"
                      onClick={() => setWmType("logo")}
                      className={[
                        "rounded-lg py-1.5 text-xs font-bold",
                        wmType === "logo"
                          ? "bg-studio-surface text-indigo-700 shadow-sm dark:text-indigo-300"
                          : "text-studio-muted",
                      ].join(" ")}
                    >
                      Logo Image
                    </button>
                  </div>

                  {wmType === "text" ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={wmText}
                        onChange={(e) => setWmText(e.target.value)}
                        placeholder="Watermark text"
                        className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] text-studio-muted">Size</label>
                          <input
                            type="number"
                            min={12}
                            max={120}
                            value={wmFontSize}
                            onChange={(e) => setWmFontSize(Number(e.target.value) || 32)}
                            className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1 text-xs font-mono text-studio-ink"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-studio-muted">Angle°</label>
                          <input
                            type="number"
                            min={-90}
                            max={90}
                            value={wmRotation}
                            onChange={(e) => setWmRotation(Number(e.target.value) || 0)}
                            className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1 text-xs font-mono text-studio-ink"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-studio-muted">Color</label>
                          <input
                            type="color"
                            value={wmColor}
                            onChange={(e) => setWmColor(e.target.value)}
                            className="h-7 w-full cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <FileDropzone
                        accept="image/*"
                        compact
                        onFilesSelected={handleLogoSelect}
                        title={logoName ? `Logo: ${logoName}` : "Upload watermark logo"}
                      />
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span>Logo Width</span>
                          <span className="font-mono">{logoWidthPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={60}
                          value={logoWidthPct}
                          onChange={(e) => setLogoWidthPct(Number(e.target.value))}
                          className="w-full accent-indigo-600"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="font-semibold text-studio-ink">Opacity</span>
                        <span className="font-mono">{Math.round(wmOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={1}
                        step={0.04}
                        value={wmOpacity}
                        onChange={(e) => setWmOpacity(Number(e.target.value))}
                        className="w-full accent-indigo-600"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-studio-ink">
                        Placement
                      </label>
                      <select
                        value={wmPlacement}
                        onChange={(e) => setWmPlacement(e.target.value as WatermarkPlacement)}
                        className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 text-xs font-semibold text-studio-ink"
                      >
                        <option value="tile">Tiled Grid</option>
                        <option value="center">Center</option>
                        <option value="bottom-right">Bottom Right</option>
                        <option value="top-left">Top Left</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Canvas Preview */}
          <div className="space-y-4 lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-studio-border px-4 py-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                    Interactive Canvas
                  </span>
                  <p className="text-[11px] text-studio-muted">
                    {mode === "blur-brush" && "Paint directly over numbers or faces to blur them"}
                    {mode === "pixelate-box" && "Drag a rectangle to pixelate a sensitive block"}
                    {mode === "solid-redact" && "Drag a rectangle to draw a solid redaction cover"}
                    {mode === "watermark" && "Adjust watermark text, opacity, or logo in sidebar"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Export format"
                    value={exportFormat}
                    onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                    className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-bold text-studio-ink"
                  >
                    <option value="image/png">PNG</option>
                    <option value="image/jpeg">JPG</option>
                    <option value="image/webp">WEBP</option>
                  </select>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleExport()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {isExporting ? "Exporting..." : "Download Protected"}
                  </button>
                </div>
              </div>

              <div className="checkerboard-bg flex min-h-[380px] items-center justify-center p-5">
                <canvas
                  ref={previewCanvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={[
                    "max-h-[540px] w-auto touch-none rounded border border-studio-border shadow-md",
                    mode === "watermark" ? "cursor-default" : "cursor-crosshair",
                  ].join(" ")}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
