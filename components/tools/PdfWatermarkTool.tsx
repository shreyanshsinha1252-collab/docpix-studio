"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Stamp } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBytes,
  formatBytes,
  hexToRgb,
  isBrowser,
  loadImageElement,
  parsePageRanges,
  stripExtension,
} from "@/lib/browser-utils";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

type WatermarkType = "text" | "image";
type PlacementMode = "center" | "tile" | "bottom-right";

export function PdfWatermarkTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewDims, setPreviewDims] = useState<{ w: number; h: number }>({ w: 595, h: 842 });

  const [watermarkType, setWatermarkType] = useState<WatermarkType>("text");
  const [text, setText] = useState<string>("CONFIDENTIAL");
  const [fontSize, setFontSize] = useState<number>(48);
  const [colorHex, setColorHex] = useState<string>("#dc2626");
  const [opacity, setOpacity] = useState<number>(0.28);
  const [rotation, setRotation] = useState<number>(-35);
  const [placement, setPlacement] = useState<PlacementMode>("center");

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoScalePct, setLogoScalePct] = useState<number>(28);

  const [applyAllPages, setApplyAllPages] = useState<boolean>(true);
  const [pageRangeText, setPageRangeText] = useState<string>("1");

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const logoUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    };
  }, []);

  const handlePdfSelect = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();
      const firstPage = doc.getPage(0);
      const { width, height } = firstPage.getSize();

      setPdfFile(file);
      setPdfBytes(bytes);
      setPageCount(count);
      setPreviewDims({ w: width, h: height });
      setPageRangeText(count > 1 ? `1-${count}` : "1");

      const pdfJsDoc = await openPdfJsDocument(bytes);
      const rendered = await renderPdfPageToDataUrl(pdfJsDoc, 1, {
        maxWidth: 640,
        mimeType: "image/jpeg",
        quality: 0.85,
        background: "#FFFFFF",
      });
      await pdfJsDoc.destroy();
      setPreviewUrl(rendered.dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load PDF.");
    }
  };

  const handleLogoSelect = (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    const url = URL.createObjectURL(file);
    logoUrlRef.current = url;
    setLogoFile(file);
    setLogoUrl(url);
  };

  const handleApplyWatermark = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    if (watermarkType === "text" && !text.trim()) {
      setErrorMessage("Enter watermark text.");
      return;
    }
    if (watermarkType === "image" && !logoUrl) {
      setErrorMessage("Upload a PNG or JPG logo image for image watermark.");
      return;
    }

    setIsExporting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { PDFDocument, StandardFonts, degrees, rgb } = await import("pdf-lib");
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const pages = doc.getPages();

      let targetIndices: number[] = [];
      if (applyAllPages) {
        targetIndices = pages.map((_, i) => i);
      } else {
        const parsed = parsePageRanges(pageRangeText, pages.length);
        if (parsed.error) {
          setErrorMessage(parsed.error);
          setIsExporting(false);
          return;
        }
        targetIndices = parsed.pages.map((p) => p - 1);
      }

      if (watermarkType === "text") {
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        const { r, g, b } = hexToRgb(colorHex);
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        const textHeight = font.heightAtSize(fontSize);

        for (const pageIdx of targetIndices) {
          const page = pages[pageIdx];
          const { width, height } = page.getSize();

          if (placement === "center") {
            const rad = (rotation * Math.PI) / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            const cx = width / 2;
            const cy = height / 2;
            const x = cx - (textWidth / 2) * cos + (textHeight / 3) * sin;
            const y = cy - (textWidth / 2) * sin - (textHeight / 3) * cos;
            page.drawText(text, {
              x,
              y,
              size: fontSize,
              font,
              color: rgb(r, g, b),
              opacity,
              rotate: degrees(rotation),
            });
          } else if (placement === "bottom-right") {
            page.drawText(text, {
              x: Math.max(24, width - textWidth - 28),
              y: 26,
              size: Math.min(fontSize, 24),
              font,
              color: rgb(r, g, b),
              opacity,
            });
          } else {
            // Tiled grid
            const stepX = Math.max(180, textWidth + 90);
            const stepY = Math.max(140, fontSize * 3);
            for (let y = 40; y < height; y += stepY) {
              for (let x = 20; x < width; x += stepX) {
                page.drawText(text, {
                  x,
                  y,
                  size: Math.min(fontSize, 32),
                  font,
                  color: rgb(r, g, b),
                  opacity,
                  rotate: degrees(rotation),
                });
              }
            }
          }
        }
      } else if (logoUrl) {
        // Normalize any image (PNG/JPG/WEBP) to PNG bytes via canvas so transparency is always preserved
        const imgEl = await loadImageElement(logoUrl);
        const canvas = document.createElement("canvas");
        canvas.width = imgEl.naturalWidth || imgEl.width;
        canvas.height = imgEl.naturalHeight || imgEl.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable.");
        ctx.drawImage(imgEl, 0, 0);
        const pngBlob = await canvasToBlob(canvas, "image/png");
        const pngBytes = await pngBlob.arrayBuffer();
        const embeddedLogo = await doc.embedPng(pngBytes);

        for (const pageIdx of targetIndices) {
          const page = pages[pageIdx];
          const { width, height } = page.getSize();
          const drawW = (width * logoScalePct) / 100;
          const drawH = (embeddedLogo.height / embeddedLogo.width) * drawW;

          if (placement === "center") {
            page.drawImage(embeddedLogo, {
              x: (width - drawW) / 2,
              y: (height - drawH) / 2,
              width: drawW,
              height: drawH,
              opacity,
            });
          } else if (placement === "bottom-right") {
            page.drawImage(embeddedLogo, {
              x: Math.max(20, width - drawW - 24),
              y: 24,
              width: drawW,
              height: drawH,
              opacity,
            });
          } else {
            const stepX = drawW + 60;
            const stepY = drawH + 60;
            for (let y = 24; y < height; y += stepY) {
              for (let x = 24; x < width; x += stepX) {
                page.drawImage(embeddedLogo, {
                  x,
                  y,
                  width: drawW,
                  height: drawH,
                  opacity,
                });
              }
            }
          }
        }
      }

      const outBytes = await doc.save({ useObjectStreams: true });
      downloadBytes(outBytes, `${stripExtension(pdfFile.name)}-watermarked.pdf`);
      setSuccessMessage(
        `Applied watermark to ${targetIndices.length} page(s) (${formatBytes(outBytes.byteLength)}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to watermark PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handlePdfSelect(files)}
          title="Drop a PDF file to add a watermark"
          subtitle="Add custom diagonal, tiled, or corner text or logo stamps with live preview."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pdfFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {pageCount} pages • {formatBytes(pdfFile.size)}
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                Change PDF
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    if (e.target.files) void handlePdfSelect(Array.from(e.target.files));
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 rounded-xl border border-studio-border bg-studio-bg p-1">
              <button
                type="button"
                onClick={() => setWatermarkType("text")}
                className={[
                  "rounded-lg py-2 text-xs font-bold transition",
                  watermarkType === "text"
                    ? "bg-studio-surface text-cyan-800 shadow-sm dark:text-cyan-300"
                    : "text-studio-muted hover:text-studio-ink",
                ].join(" ")}
              >
                Text Watermark
              </button>
              <button
                type="button"
                onClick={() => setWatermarkType("image")}
                className={[
                  "rounded-lg py-2 text-xs font-bold transition",
                  watermarkType === "image"
                    ? "bg-studio-surface text-cyan-800 shadow-sm dark:text-cyan-300"
                    : "text-studio-muted hover:text-studio-ink",
                ].join(" ")}
              >
                Image / Logo
              </button>
            </div>

            {watermarkType === "text" ? (
              <div className="space-y-4">
                <div>
                  <label htmlFor="wm-text" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                    Watermark Text
                  </label>
                  <input
                    id="wm-text"
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm font-semibold text-studio-ink focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-semibold text-studio-ink">Font Size</span>
                      <span className="font-mono">{fontSize}pt</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={96}
                      value={fontSize}
                      onChange={(e) => setFontSize(Number(e.target.value))}
                      className="w-full accent-cyan-600"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-semibold text-studio-ink">Angle</span>
                      <span className="font-mono">{rotation}°</span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      value={rotation}
                      onChange={(e) => setRotation(Number(e.target.value))}
                      className="w-full accent-cyan-600"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-studio-border bg-studio-bg px-3 py-2">
                  <span className="text-xs font-semibold text-studio-ink">Text Color</span>
                  <input
                    type="color"
                    aria-label="Watermark color"
                    value={colorHex}
                    onChange={(e) => setColorHex(e.target.value)}
                    className="h-7 w-10 cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <FileDropzone
                  accept="image/*"
                  compact
                  onFilesSelected={handleLogoSelect}
                  title={logoFile ? `Logo: ${logoFile.name}` : "Upload PNG / JPG logo"}
                  subtitle="Transparent PNGs blend cleanly."
                />
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-studio-ink">Logo Width (% of page)</span>
                    <span className="font-mono">{logoScalePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={80}
                    value={logoScalePct}
                    onChange={(e) => setLogoScalePct(Number(e.target.value))}
                    className="w-full accent-cyan-600"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-semibold text-studio-ink">Opacity</span>
                <span className="font-mono">{Math.round(opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="w-full accent-cyan-600"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-studio-ink">Placement</span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "center" as PlacementMode, label: "Center" },
                  { id: "tile" as PlacementMode, label: "Tile Grid" },
                  { id: "bottom-right" as PlacementMode, label: "Corner" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPlacement(opt.id)}
                    className={[
                      "rounded-xl border py-2 text-xs font-bold transition",
                      placement === opt.id
                        ? "border-cyan-600 bg-cyan-50 text-cyan-900 dark:border-cyan-500 dark:bg-cyan-950/60 dark:text-cyan-200"
                        : "border-studio-border bg-studio-surface text-studio-muted",
                    ].join(" ")}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-studio-border pt-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-studio-ink">
                <input
                  type="checkbox"
                  checked={applyAllPages}
                  onChange={(e) => setApplyAllPages(e.target.checked)}
                  className="rounded border-slate-300 accent-cyan-600"
                />
                Apply to all {pageCount} pages
              </label>
              {!applyAllPages && (
                <input
                  type="text"
                  value={pageRangeText}
                  onChange={(e) => setPageRangeText(e.target.value)}
                  placeholder="Pages e.g. 1-3, 5"
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-studio-ink"
                />
              )}
            </div>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleApplyWatermark()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
            >
              {isExporting ? <Stamp className="h-4 w-4 animate-pulse" /> : <Download className="h-4 w-4" />}
              {isExporting ? "Stamping PDF..." : "Apply Watermark & Download"}
            </button>

            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {errorMessage}
              </div>
            )}
            {successMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                {successMessage}
              </div>
            )}
          </div>

          {/* Visual Preview of Page 1 */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                Live Page 1 Preview
              </span>
              <span className="font-mono text-[11px] text-studio-muted">
                {Math.round(previewDims.w)} × {Math.round(previewDims.h)} pt
              </span>
            </div>

            <div className="flex items-center justify-center rounded-xl bg-studio-bg p-6">
              {previewUrl ? (
                <div className="relative inline-block overflow-hidden rounded border border-studio-border bg-white shadow-md">
                  <img
                    src={previewUrl}
                    alt="PDF Page 1 preview"
                    className="block max-h-[540px] w-auto select-none"
                  />
                  {/* CSS overlay approximation */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {watermarkType === "text" && placement === "center" && (
                      <div
                        className="absolute inset-0 flex items-center justify-center whitespace-nowrap font-sans font-bold"
                        style={{
                          color: colorHex,
                          opacity,
                          fontSize: `${Math.max(12, Math.round(fontSize * 0.72))}px`,
                          transform: `rotate(${-rotation}deg)`,
                        }}
                      >
                        {text}
                      </div>
                    )}
                    {watermarkType === "text" && placement === "bottom-right" && (
                      <div
                        className="absolute bottom-3 right-4 font-sans font-bold"
                        style={{
                          color: colorHex,
                          opacity,
                          fontSize: `${Math.min(18, Math.round(fontSize * 0.55))}px`,
                        }}
                      >
                        {text}
                      </div>
                    )}
                    {watermarkType === "text" && placement === "tile" && (
                      <div className="grid h-full w-full grid-cols-3 place-items-center gap-4 p-4">
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <span
                            key={idx}
                            className="whitespace-nowrap font-sans font-bold"
                            style={{
                              color: colorHex,
                              opacity,
                              fontSize: `${Math.min(20, Math.round(fontSize * 0.48))}px`,
                              transform: `rotate(${-rotation}deg)`,
                            }}
                          >
                            {text}
                          </span>
                        ))}
                      </div>
                    )}
                    {watermarkType === "image" && logoUrl && placement === "center" && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <img
                          src={logoUrl}
                          alt="Logo watermark preview"
                          style={{ width: `${logoScalePct}%`, opacity }}
                          className="object-contain"
                        />
                      </div>
                    )}
                    {watermarkType === "image" && logoUrl && placement === "bottom-right" && (
                      <img
                        src={logoUrl}
                        alt="Logo watermark preview"
                        style={{ width: `${logoScalePct}%`, opacity }}
                        className="absolute bottom-3 right-3 object-contain"
                      />
                    )}
                    {watermarkType === "image" && logoUrl && placement === "tile" && (
                      <div className="grid h-full w-full grid-cols-3 place-items-center gap-3 p-4">
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <img
                            key={idx}
                            src={logoUrl}
                            alt="Logo tile preview"
                            style={{ width: "65%", opacity }}
                            className="object-contain"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-studio-muted">Rendering preview...</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
