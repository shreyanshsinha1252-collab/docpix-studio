"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  Highlighter,
  Info,
  MousePointer,
  PenTool,
  ShieldAlert,
  Square,
  Trash2,
  Type,
} from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  downloadBytes,
  formatBytes,
  hexToRgb,
  isBrowser,
  stripExtension,
} from "@/lib/browser-utils";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";

type EditorMode = "select" | "text" | "highlight" | "redact" | "blur" | "draw";

interface TextAnnotation {
  id: string;
  type: "text";
  page: number;
  x: number; // normalized 0..1 from left
  y: number; // normalized 0..1 from top
  text: string;
  fontSize: number; // in PDF pt
  color: string;
}

interface RectAnnotation {
  id: string;
  type: "highlight" | "redact" | "blur";
  page: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  color: string;
  opacity: number;
}

interface DrawAnnotation {
  id: string;
  type: "draw";
  page: number;
  points: { x: number; y: number }[];
  color: string;
  strokeWidth: number;
}

type Annotation = TextAnnotation | RectAnnotation | DrawAnnotation;

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PdfEditorTool() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string | null>(null);
  const [pagePdfSize, setPagePdfSize] = useState<{ w: number; h: number }>({ w: 595, h: 842 });

  const [mode, setMode] = useState<EditorMode>("text");
  const [activeColor, setActiveColor] = useState<string>("#111827");
  const [textSize, setTextSize] = useState<number>(16);
  const [defaultText, setDefaultText] = useState<string>("Approved");
  const [strokeWidth, setStrokeWidth] = useState<number>(2.5);
  const [flattenForRedaction, setFlattenForRedaction] = useState<boolean>(true);

  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftRect, setDraftRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[] | null>(null);

  const [isLoadingPage, setIsLoadingPage] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    kind: "rect" | "draw" | "move";
    startX: number;
    startY: number;
    itemId?: string;
    origX?: number;
    origY?: number;
  } | null>(null);

  const loadPagePreview = useCallback(async (bytes: Uint8Array, pageNum: number) => {
    if (!isBrowser()) return;
    setIsLoadingPage(true);
    try {
      const pdfJsDoc = await openPdfJsDocument(bytes);
      const page = await pdfJsDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      setPagePdfSize({ w: baseVp.width, h: baseVp.height });

      const rendered = await renderPdfPageToDataUrl(pdfJsDoc, pageNum, {
        maxWidth: 820,
        mimeType: "image/png",
        background: "#FFFFFF",
      });
      await pdfJsDoc.destroy();
      setPagePreviewUrl(rendered.dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to render PDF page.");
    } finally {
      setIsLoadingPage(false);
    }
  }, []);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const count = doc.getPageCount();
      setPdfFile(file);
      setPdfBytes(bytes);
      setPageCount(count);
      setCurrentPage(1);
      setAnnotations([]);
      setSelectedId(null);
      await loadPagePreview(bytes, 1);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not open PDF.");
    }
  };

  useEffect(() => {
    if (pdfBytes && currentPage >= 1 && currentPage <= pageCount) {
      void loadPagePreview(pdfBytes, currentPage);
    }
  }, [currentPage, loadPagePreview, pageCount, pdfBytes]);

  const pageAnnotations = useMemo(
    () => annotations.filter((a) => a.page === currentPage),
    [annotations, currentPage]
  );

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedId) ?? null,
    [annotations, selectedId]
  );

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pos = getNormalizedCoords(e.clientX, e.clientY);

    if (mode === "text") {
      const newItem: TextAnnotation = {
        id: uid(),
        type: "text",
        page: currentPage,
        x: pos.x,
        y: pos.y,
        text: defaultText.trim() || "Note",
        fontSize: textSize,
        color: activeColor,
      };
      setAnnotations((prev) => [...prev, newItem]);
      setSelectedId(newItem.id);
      setMode("select");
      return;
    }

    if (mode === "highlight" || mode === "redact" || mode === "blur") {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragOriginRef.current = { kind: "rect", startX: pos.x, startY: pos.y };
      setDraftRect({ x: pos.x, y: pos.y, w: 0, h: 0 });
      return;
    }

    if (mode === "draw") {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragOriginRef.current = { kind: "draw", startX: pos.x, startY: pos.y };
      setDraftPoints([pos]);
      return;
    }

    if (mode === "select") {
      setSelectedId(null);
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragOriginRef.current;
    if (!drag) return;
    const pos = getNormalizedCoords(e.clientX, e.clientY);

    if (drag.kind === "rect") {
      const x = Math.min(drag.startX, pos.x);
      const y = Math.min(drag.startY, pos.y);
      const w = Math.abs(pos.x - drag.startX);
      const h = Math.abs(pos.y - drag.startY);
      setDraftRect({ x, y, w, h });
    } else if (drag.kind === "draw") {
      setDraftPoints((prev) => (prev ? [...prev, pos] : [pos]));
    } else if (drag.kind === "move" && drag.itemId && drag.origX !== undefined && drag.origY !== undefined) {
      const dx = pos.x - drag.startX;
      const dy = pos.y - drag.startY;
      setAnnotations((prev) =>
        prev.map((ann) => {
          if (ann.id !== drag.itemId || ann.type === "draw") return ann;
          return {
            ...ann,
            x: Math.max(0, Math.min(0.95, drag.origX! + dx)),
            y: Math.max(0, Math.min(0.95, drag.origY! + dy)),
          };
        })
      );
    }
  };

  const handleOverlayPointerUp = () => {
    const drag = dragOriginRef.current;
    if (!drag) return;

    if (drag.kind === "rect" && draftRect && draftRect.w > 0.01 && draftRect.h > 0.01) {
      const rectKind: RectAnnotation["type"] =
        mode === "highlight" ? "highlight" : mode === "blur" ? "blur" : "redact";
      const newRect: RectAnnotation = {
        id: uid(),
        type: rectKind,
        page: currentPage,
        x: draftRect.x,
        y: draftRect.y,
        w: draftRect.w,
        h: draftRect.h,
        color:
          rectKind === "highlight"
            ? "#FACC15"
            : rectKind === "blur"
              ? "#0F172A"
              : activeColor === "#ffffff"
                ? "#FFFFFF"
                : "#000000",
        opacity: rectKind === "highlight" ? 0.35 : 1,
      };
      setAnnotations((prev) => [...prev, newRect]);
      setSelectedId(newRect.id);
    } else if (drag.kind === "draw" && draftPoints && draftPoints.length >= 2) {
      const newDraw: DrawAnnotation = {
        id: uid(),
        type: "draw",
        page: currentPage,
        points: draftPoints,
        color: activeColor,
        strokeWidth,
      };
      setAnnotations((prev) => [...prev, newDraw]);
      setSelectedId(newDraw.id);
    }

    dragOriginRef.current = null;
    setDraftRect(null);
    setDraftPoints(null);
  };

  const startMovingAnnotation = (e: React.PointerEvent, ann: Annotation) => {
    if (mode !== "select" || ann.type === "draw") return;
    e.stopPropagation();
    setSelectedId(ann.id);
    const pos = getNormalizedCoords(e.clientX, e.clientY);
    dragOriginRef.current = {
      kind: "move",
      startX: pos.x,
      startY: pos.y,
      itemId: ann.id,
      origX: ann.x,
      origY: ann.y,
    };
  };

  const handleExportPdf = async () => {
    if (!isBrowser() || !pdfBytes || !pdfFile) return;
    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");

      if (!flattenForRedaction) {
        // Vector overlay mode via pdf-lib
        const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        const pages = doc.getPages();
        const font = await doc.embedFont(StandardFonts.Helvetica);

        for (const ann of annotations) {
          const page = pages[ann.page - 1];
          if (!page) continue;
          const { width, height } = page.getSize();

          if (ann.type === "text") {
            const { r, g, b } = hexToRgb(ann.color);
            const pdfX = ann.x * width;
            const pdfY = height - ann.y * height - ann.fontSize * 0.85;
            page.drawText(ann.text, {
              x: pdfX,
              y: Math.max(4, pdfY),
              size: ann.fontSize,
              font,
              color: rgb(r, g, b),
            });
          } else if (ann.type === "highlight" || ann.type === "redact" || ann.type === "blur") {
            const { r, g, b } = hexToRgb(ann.color);
            const boxW = ann.w * width;
            const boxH = ann.h * height;
            const boxX = ann.x * width;
            const boxY = height - ann.y * height - boxH;
            page.drawRectangle({
              x: boxX,
              y: boxY,
              width: boxW,
              height: boxH,
              color: rgb(r, g, b),
              opacity: ann.opacity,
            });
          } else if (ann.type === "draw" && ann.points.length >= 2) {
            const { r, g, b } = hexToRgb(ann.color);
            for (let i = 1; i < ann.points.length; i += 1) {
              const p1 = ann.points[i - 1];
              const p2 = ann.points[i];
              page.drawLine({
                start: { x: p1.x * width, y: height - p1.y * height },
                end: { x: p2.x * width, y: height - p2.y * height },
                thickness: ann.strokeWidth,
                color: rgb(r, g, b),
              });
            }
          }
        }

        const outBytes = await doc.save({ useObjectStreams: true });
        downloadBytes(outBytes, `${stripExtension(pdfFile.name)}-edited-overlay.pdf`);
        setStatusMessage(
          `Saved vector overlay PDF (${annotations.length} annotation(s), ${formatBytes(outBytes.byteLength)}).`
        );
      } else {
        // Redaction-safe flattened export: burn pages + annotations onto raster canvas
        const pdfJsDoc = await openPdfJsDocument(pdfBytes);
        const outDoc = await PDFDocument.create();
        const renderScale = 2.4; // ~173 DPI crisp rasterization

        for (let p = 1; p <= pdfJsDoc.numPages; p += 1) {
          const page = await pdfJsDoc.getPage(p);
          const baseVp = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: renderScale });

          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas context unavailable.");

          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({ canvasContext: ctx, viewport: vp }).promise;

          const pageAnns = annotations.filter((a) => a.page === p);
          for (const ann of pageAnns) {
            if (ann.type === "blur") {
              const bx = Math.max(0, Math.floor(ann.x * canvas.width));
              const by = Math.max(0, Math.floor(ann.y * canvas.height));
              const bw = Math.max(4, Math.round(ann.w * canvas.width));
              const bh = Math.max(4, Math.round(ann.h * canvas.height));
              const tinyW = Math.max(1, Math.round(bw / 14));
              const tinyH = Math.max(1, Math.round(bh / 14));
              const tiny = document.createElement("canvas");
              tiny.width = tinyW;
              tiny.height = tinyH;
              const tCtx = tiny.getContext("2d");
              if (tCtx) {
                tCtx.drawImage(canvas, bx, by, bw, bh, 0, 0, tinyW, tinyH);
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(tiny, 0, 0, tinyW, tinyH, bx, by, bw, bh);
                ctx.restore();
              }
            } else if (ann.type === "highlight" || ann.type === "redact") {
              ctx.save();
              ctx.globalAlpha = ann.opacity;
              ctx.fillStyle = ann.color;
              ctx.fillRect(
                ann.x * canvas.width,
                ann.y * canvas.height,
                ann.w * canvas.width,
                ann.h * canvas.height
              );
              ctx.restore();
            } else if (ann.type === "draw" && ann.points.length >= 2) {
              ctx.save();
              ctx.strokeStyle = ann.color;
              ctx.lineWidth = ann.strokeWidth * renderScale;
              ctx.lineCap = "round";
              ctx.lineJoin = "round";
              ctx.beginPath();
              ctx.moveTo(ann.points[0].x * canvas.width, ann.points[0].y * canvas.height);
              for (let i = 1; i < ann.points.length; i += 1) {
                ctx.lineTo(ann.points[i].x * canvas.width, ann.points[i].y * canvas.height);
              }
              ctx.stroke();
              ctx.restore();
            } else if (ann.type === "text") {
              ctx.save();
              ctx.fillStyle = ann.color;
              ctx.font = `${Math.round(ann.fontSize * renderScale)}px sans-serif`;
              ctx.textBaseline = "top";
              ctx.fillText(ann.text, ann.x * canvas.width, ann.y * canvas.height);
              ctx.restore();
            }
          }

          const jpgDataUrl = canvas.toDataURL("image/jpeg", 0.9);
          const jpgResp = await fetch(jpgDataUrl);
          const embeddedJpg = await outDoc.embedJpg(await jpgResp.arrayBuffer());
          const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
          outPage.drawImage(embeddedJpg, {
            x: 0,
            y: 0,
            width: baseVp.width,
            height: baseVp.height,
          });
        }

        await pdfJsDoc.destroy();
        const outBytes = await outDoc.save({ useObjectStreams: true });
        downloadBytes(outBytes, `${stripExtension(pdfFile.name)}-redacted-flattened.pdf`);
        setStatusMessage(
          `Saved redaction-safe flattened PDF (${formatBytes(outBytes.byteLength)}). Covered text cannot be copied.`
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to export edited PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border border-studio-border bg-studio-surface p-4 text-xs text-studio-muted shadow-card">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
        <p>
          <strong className="text-studio-ink">Honest Overlay &amp; Redaction Editor:</strong>{" "}
          Vector mode adds new Helvetica text, highlights, and drawings on top of existing pages
          (without modifying embedded original fonts). Enable{" "}
          <strong className="text-studio-ink">Flatten Pages (Redaction-Safe)</strong> when
          redacting sensitive fields so underlying PDF text is permanently flattened into pixels.
        </p>
      </div>

      {!pdfFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PDF file to add overlays or redact areas"
          subtitle="Place text notes, highlights, signatures/drawings, and redaction-safe cover boxes."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Toolbar & Inspector */}
          <div className="space-y-4 rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card lg:col-span-4">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pdfFile.name}</p>
                <p className="font-mono text-[11px] text-studio-muted">
                  Page {currentPage} / {pageCount} • {Math.round(pagePdfSize.w)}×
                  {Math.round(pagePdfSize.h)} pt
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                Change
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

            {/* Tool Mode Buttons */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-studio-ink">Tool</span>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-3">
                {[
                  { id: "select" as EditorMode, label: "Select", icon: MousePointer },
                  { id: "text" as EditorMode, label: "Text", icon: Type },
                  { id: "highlight" as EditorMode, label: "Highlight", icon: Highlighter },
                  { id: "redact" as EditorMode, label: "Redact", icon: Square },
                  { id: "blur" as EditorMode, label: "Blur Box", icon: EyeOff },
                  { id: "draw" as EditorMode, label: "Draw", icon: PenTool },
                ].map((tool) => {
                  const Icon = tool.icon;
                  const active = mode === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => setMode(tool.id)}
                      className={[
                        "flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-bold transition",
                        active
                          ? "border-studio-ink bg-studio-ink text-studio-bg"
                          : "border-studio-border bg-studio-surface text-studio-muted hover:text-studio-ink",
                      ].join(" ")}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tool.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tool options */}
            <div className="space-y-3 rounded-xl border border-studio-border bg-studio-bg p-3">
              {mode === "text" && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-studio-ink">
                    Text to Place (click on page)
                  </label>
                  <input
                    type="text"
                    value={defaultText}
                    onChange={(e) => setDefaultText(e.target.value)}
                    className="w-full rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-xs text-studio-ink"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-studio-ink">Ink / Box Color</span>
                <div className="flex items-center gap-1.5">
                  {["#111827", "#dc2626", "#2563eb", "#ffffff"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setActiveColor(c)}
                      aria-label={`Select color ${c}`}
                      className={[
                        "h-6 w-6 rounded-md border",
                        activeColor === c ? "ring-2 ring-indigo-500" : "border-studio-border",
                      ].join(" ")}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom ink color"
                    value={activeColor}
                    onChange={(e) => setActiveColor(e.target.value)}
                    className="h-6 w-7 cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
                  />
                </div>
              </div>

              {(mode === "text" || selectedAnnotation?.type === "text") && (
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="font-semibold text-studio-ink">Font Size</span>
                    <span className="font-mono">
                      {selectedAnnotation?.type === "text" ? selectedAnnotation.fontSize : textSize}pt
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={48}
                    value={selectedAnnotation?.type === "text" ? selectedAnnotation.fontSize : textSize}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTextSize(val);
                      if (selectedAnnotation?.type === "text") {
                        setAnnotations((prev) =>
                          prev.map((a) =>
                            a.id === selectedAnnotation.id && a.type === "text"
                              ? { ...a, fontSize: val }
                              : a
                          )
                        );
                      }
                    }}
                    className="w-full accent-slate-800"
                  />
                </div>
              )}

              {mode === "draw" && (
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="font-semibold text-studio-ink">Pen Thickness</span>
                    <span className="font-mono">{strokeWidth}pt</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={0.5}
                    value={strokeWidth}
                    onChange={(e) => setStrokeWidth(Number(e.target.value))}
                    className="w-full accent-slate-800"
                  />
                </div>
              )}
            </div>

            {/* Selected Annotation Editor */}
            {selectedAnnotation && (
              <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-950 capitalize dark:text-indigo-200">
                    Selected {selectedAnnotation.type}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAnnotations((prev) => prev.filter((a) => a.id !== selectedAnnotation.id));
                      setSelectedId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-studio-surface px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
                {selectedAnnotation.type === "text" && (
                  <input
                    type="text"
                    value={selectedAnnotation.text}
                    onChange={(e) =>
                      setAnnotations((prev) =>
                        prev.map((a) =>
                          a.id === selectedAnnotation.id && a.type === "text"
                            ? { ...a, text: e.target.value }
                            : a
                        )
                      )
                    }
                    className="w-full rounded-lg border border-indigo-200 bg-studio-surface px-2.5 py-1.5 text-xs text-studio-ink dark:border-indigo-800"
                  />
                )}
              </div>
            )}

            {/* Page Controls & Clear */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={annotations.length === 0}
                onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
                className="rounded-lg border border-studio-border px-2.5 py-1.5 font-semibold text-studio-ink hover:bg-studio-elevated disabled:opacity-40"
              >
                Undo Last
              </button>
              <button
                type="button"
                disabled={pageAnnotations.length === 0}
                onClick={() =>
                  setAnnotations((prev) => prev.filter((a) => a.page !== currentPage))
                }
                className="rounded-lg border border-studio-border px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/50"
              >
                Clear Page ({pageAnnotations.length})
              </button>
            </div>

            {/* Export Mode */}
            <div className="space-y-3 border-t border-studio-border pt-3">
              <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/40">
                <input
                  type="checkbox"
                  checked={flattenForRedaction}
                  onChange={(e) => setFlattenForRedaction(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 accent-amber-700"
                />
                <span>
                  <strong className="flex items-center gap-1 text-amber-950 dark:text-amber-200">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                    Flatten Pages (Redaction-Safe)
                  </strong>
                  <span className="mt-0.5 block text-[11px] text-amber-900 dark:text-amber-300/90">
                    Recommended when redacting sensitive info — burns boxes permanently into page
                    images so underlying text is erased. Uncheck for non-destructive vector
                    overlays.
                  </span>
                </span>
              </label>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExportPdf()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-studio-ink px-4 py-3 text-sm font-bold text-studio-bg shadow-sm hover:opacity-90 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {isExporting
                  ? "Exporting PDF..."
                  : flattenForRedaction
                    ? "Export Redaction-Safe PDF"
                    : "Export Vector Overlay PDF"}
              </button>
            </div>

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

          {/* Interactive Page Canvas */}
          <div className="space-y-3 rounded-2xl border border-studio-border bg-studio-surface p-4 shadow-card lg:col-span-8">
            <div className="flex items-center justify-between border-b border-studio-border pb-3">
              <span className="text-xs font-semibold text-studio-muted">
                {mode === "text" && "Click anywhere on the page to place text"}
                {mode === "highlight" && "Drag on the page to highlight an area"}
                {mode === "redact" && "Drag on the page to draw a solid redaction cover box"}
                {mode === "blur" && "Drag over Aadhaar / phone numbers to blur/pixelate"}
                {mode === "draw" && "Draw freehand notes or a signature directly on the page"}
                {mode === "select" && "Click an annotation to select, edit, or drag-move it"}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="rounded-lg border border-studio-border p-1.5 text-studio-ink hover:bg-studio-elevated disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-mono text-xs font-bold text-studio-ink">
                  {currentPage} / {pageCount}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= pageCount}
                  onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                  aria-label="Next page"
                  className="rounded-lg border border-studio-border p-1.5 text-studio-ink hover:bg-studio-elevated disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex justify-center overflow-auto rounded-xl bg-studio-bg p-4 sm:p-6">
              {isLoadingPage || !pagePreviewUrl ? (
                <div className="flex min-h-[420px] items-center justify-center text-sm text-studio-muted">
                  Rendering page {currentPage}...
                </div>
              ) : (
                <div
                  ref={overlayRef}
                  onPointerDown={handleOverlayPointerDown}
                  onPointerMove={handleOverlayPointerMove}
                  onPointerUp={handleOverlayPointerUp}
                  onPointerCancel={handleOverlayPointerUp}
                  className={[
                    "relative inline-block touch-none select-none overflow-hidden rounded border border-studio-border bg-white shadow-md",
                    mode === "select" ? "cursor-default" : "cursor-crosshair",
                  ].join(" ")}
                >
                  <img
                    src={pagePreviewUrl}
                    alt={`PDF Page ${currentPage}`}
                    draggable={false}
                    className="block max-h-[680px] w-auto select-none"
                  />

                  {/* Vector SVG overlay for freehand drawings */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {pageAnnotations
                      .filter((a): a is DrawAnnotation => a.type === "draw")
                      .map((draw) => (
                        <polyline
                          key={draw.id}
                          fill="none"
                          stroke={draw.color}
                          strokeWidth={draw.strokeWidth * 0.22}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={draw.points.map((pt) => `${pt.x * 100},${pt.y * 100}`).join(" ")}
                        />
                      ))}
                    {draftPoints && draftPoints.length >= 2 && (
                      <polyline
                        fill="none"
                        stroke={activeColor}
                        strokeWidth={strokeWidth * 0.22}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={draftPoints.map((pt) => `${pt.x * 100},${pt.y * 100}`).join(" ")}
                      />
                    )}
                  </svg>

                  {/* Rects & Text layers */}
                  {pageAnnotations.map((ann) => {
                    const isSel = ann.id === selectedId;
                    if (ann.type === "blur") {
                      return (
                        <div
                          key={ann.id}
                          onPointerDown={(e) => startMovingAnnotation(e, ann)}
                          style={{
                            left: `${ann.x * 100}%`,
                            top: `${ann.y * 100}%`,
                            width: `${ann.w * 100}%`,
                            height: `${ann.h * 100}%`,
                            backdropFilter: "blur(8px)",
                            WebkitBackdropFilter: "blur(8px)",
                            backgroundColor: "rgba(15, 23, 42, 0.14)",
                          }}
                          className={[
                            "absolute border border-slate-500/50",
                            mode === "select" ? "cursor-move" : "pointer-events-none",
                            isSel ? "ring-2 ring-indigo-600 ring-offset-1" : "",
                          ].join(" ")}
                        />
                      );
                    }
                    if (ann.type === "highlight" || ann.type === "redact") {
                      return (
                        <div
                          key={ann.id}
                          onPointerDown={(e) => startMovingAnnotation(e, ann)}
                          style={{
                            left: `${ann.x * 100}%`,
                            top: `${ann.y * 100}%`,
                            width: `${ann.w * 100}%`,
                            height: `${ann.h * 100}%`,
                            backgroundColor: ann.color,
                            opacity: ann.opacity,
                          }}
                          className={[
                            "absolute",
                            mode === "select" ? "cursor-move" : "pointer-events-none",
                            isSel ? "ring-2 ring-indigo-600 ring-offset-1" : "",
                          ].join(" ")}
                        />
                      );
                    }
                    if (ann.type === "text") {
                      return (
                        <div
                          key={ann.id}
                          onPointerDown={(e) => startMovingAnnotation(e, ann)}
                          style={{
                            left: `${ann.x * 100}%`,
                            top: `${ann.y * 100}%`,
                            color: ann.color,
                            fontSize: `${Math.max(10, Math.round(ann.fontSize * 0.95))}px`,
                          }}
                          className={[
                            "absolute whitespace-nowrap font-sans leading-none",
                            mode === "select"
                              ? "cursor-move rounded px-1 hover:bg-indigo-50/40"
                              : "pointer-events-none",
                            isSel ? "ring-2 ring-indigo-500" : "",
                          ].join(" ")}
                        >
                          {ann.text}
                        </div>
                      );
                    }
                    return null;
                  })}

                  {/* Active selection drag rectangle */}
                  {draftRect && (
                    <div
                      style={{
                        left: `${draftRect.x * 100}%`,
                        top: `${draftRect.y * 100}%`,
                        width: `${draftRect.w * 100}%`,
                        height: `${draftRect.h * 100}%`,
                        backgroundColor:
                          mode === "highlight"
                            ? "rgba(250, 204, 21, 0.35)"
                            : mode === "blur"
                              ? "rgba(15, 23, 42, 0.2)"
                              : activeColor === "#ffffff"
                                ? "rgba(255,255,255,0.9)"
                                : "rgba(0,0,0,0.85)",
                        backdropFilter: mode === "blur" ? "blur(6px)" : undefined,
                      }}
                      className="pointer-events-none absolute border border-dashed border-indigo-600"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
