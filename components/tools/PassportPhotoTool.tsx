"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Eraser,
  Grid,
  Printer,
  RotateCcw,
  Sparkles,
  UserSquare2,
  Wand2,
} from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBlob,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";
import { type DimensionUnit, injectJpegDpi, injectPngDpi, toPixels } from "@/lib/image-dpi";

interface PassportPreset {
  id: string;
  label: string;
  countryNote: string;
  widthMm: number;
  heightMm: number;
}

const PRESETS: PassportPreset[] = [
  {
    id: "in-passport",
    label: "India Passport (35 × 45 mm)",
    countryNote: "Official Indian Passport & Visa",
    widthMm: 35,
    heightMm: 45,
  },
  {
    id: "pan-card",
    label: "PAN Card (25 × 35 mm)",
    countryNote: "NSDL / UTIITSL PAN Card",
    widthMm: 25,
    heightMm: 35,
  },
  {
    id: "aadhaar-id",
    label: "Aadhaar / Voter ID (30 × 40 mm)",
    countryNote: "Aadhaar, Voter & College ID",
    widthMm: 30,
    heightMm: 40,
  },
  {
    id: "us-visa",
    label: "US Visa (2 × 2 inch)",
    countryNote: "51 × 51 mm Square Visa / OCI",
    widthMm: 50.8,
    heightMm: 50.8,
  },
  {
    id: "uk-eu-visa",
    label: "UK / EU / Schengen Visa (35 × 45 mm)",
    countryNote: "UK, Europe & Schengen",
    widthMm: 35,
    heightMm: 45,
  },
  {
    id: "stamp-size",
    label: "Stamp Size (20 × 25 mm)",
    countryNote: "Indian Stamp Photo",
    widthMm: 20,
    heightMm: 25,
  },
  {
    id: "custom",
    label: "Custom Size",
    countryNote: "Set width & height in mm, cm, inch, or px",
    widthMm: 35,
    heightMm: 45,
  },
];

const BG_SWATCHES: { label: string; value: string }[] = [
  { label: "White", value: "#FFFFFF" },
  { label: "Light Blue", value: "#DBEAFE" },
  { label: "Grey", value: "#E5E7EB" },
  { label: "Red", value: "#DC2626" },
  { label: "Transparent", value: "transparent" },
];

type CutoutMode = "original" | "ai" | "fallback";
type SheetSize = "a4" | "4x6" | "5x7";
type SheetOrientation = "portrait" | "landscape";
type BorderStyle = "none" | "light" | "dark";
type ViewMode = "single" | "sheet";

const PRINT_DPI = 300;
const COUNT_PILLS = [0, 4, 6, 8, 12, 30];

function customUnitToMm(value: number, unit: DimensionUnit): number {
  const safe = Math.max(0.1, value);
  switch (unit) {
    case "mm":
      return safe;
    case "cm":
      return safe * 10;
    case "inch":
      return safe * 25.4;
    case "px":
      return (safe / PRINT_DPI) * 25.4;
  }
}

async function removeBackdropFallback(imageUrl: string, tolerance: number): Promise<string> {
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");

  ctx.drawImage(img, 0, 0, cw, ch);
  const imgData = ctx.getImageData(0, 0, cw, ch);
  const data = imgData.data;

  const samplePoints = [
    [2, 2],
    [cw - 3, 2],
    [Math.floor(cw * 0.15), 2],
    [Math.floor(cw * 0.85), 2],
    [2, Math.floor(ch * 0.2)],
    [cw - 3, Math.floor(ch * 0.2)],
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const [sx, sy] of samplePoints) {
    const x = Math.max(0, Math.min(cw - 1, sx));
    const y = Math.max(0, Math.min(ch - 1, sy));
    const idx = (y * cw + x) * 4;
    rSum += data[idx];
    gSum += data[idx + 1];
    bSum += data[idx + 2];
  }
  const bgR = rSum / samplePoints.length;
  const bgG = gSum / samplePoints.length;
  const bgB = bSum / samplePoints.length;

  const softBand = Math.max(12, tolerance * 0.35);
  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - bgR;
    const dg = data[i + 1] - bgG;
    const db = data[i + 2] - bgB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist <= tolerance) {
      data[i + 3] = 0;
    } else if (dist < tolerance + softBand) {
      const ratio = (dist - tolerance) / softBand;
      data[i + 3] = Math.round(data[i + 3] * ratio);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const blob = await canvasToBlob(canvas, "image/png");
  return URL.createObjectURL(blob);
}

export function PassportPhotoTool() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [aiCutoutUrl, setAiCutoutUrl] = useState<string | null>(null);
  const [fallbackCutoutUrl, setFallbackCutoutUrl] = useState<string | null>(null);
  const [cutoutMode, setCutoutMode] = useState<CutoutMode>("original");

  const [viewMode, setViewMode] = useState<ViewMode>("single");
  const [presetId, setPresetId] = useState<string>("in-passport");
  const [customUnit, setCustomUnit] = useState<DimensionUnit>("mm");
  const [customW, setCustomW] = useState<number>(35);
  const [customH, setCustomH] = useState<number>(45);

  const [bgColor, setBgColor] = useState<string>("#FFFFFF");
  const [borderStyle, setBorderStyle] = useState<BorderStyle>("light");
  const [showFaceGuide, setShowFaceGuide] = useState<boolean>(true);

  const [enableNameDate, setEnableNameDate] = useState<boolean>(false);
  const [stampName, setStampName] = useState<string>("AARAV SHARMA");
  const [stampDate, setStampDate] = useState<string>("25-12-2026");

  const [zoom, setZoom] = useState<number>(1.05);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [rotationDeg, setRotationDeg] = useState<number>(0);

  const [isRemovingBg, setIsRemovingBg] = useState<boolean>(false);
  const [bgProgressText, setBgProgressText] = useState<string>("");
  const [bgFallbackNotice, setBgFallbackNotice] = useState<string | null>(null);
  const [fallbackTolerance, setFallbackTolerance] = useState<number>(48);

  const [sheetSize, setSheetSize] = useState<SheetSize>("4x6");
  const [sheetOrientation, setSheetOrientation] = useState<SheetOrientation>("portrait");
  const [gapMm, setGapMm] = useState<number>(2);
  const [marginMm, setMarginMm] = useState<number>(4);
  const [showCutMarks, setShowCutMarks] = useState<boolean>(true);
  const [copyLimit, setCopyLimit] = useState<number>(0); // 0 = auto max
  const [autoRotateSheetTiles, setAutoRotateSheetTiles] = useState<boolean>(false);
  const [isExportingSheet, setIsExportingSheet] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const singleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const urlsRef = useRef<{ orig: string | null; ai: string | null; fb: string | null }>({
    orig: null,
    ai: null,
    fb: null,
  });

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      if (urls.orig) URL.revokeObjectURL(urls.orig);
      if (urls.ai) URL.revokeObjectURL(urls.ai);
      if (urls.fb) URL.revokeObjectURL(urls.fb);
    };
  }, []);

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === presetId) ?? PRESETS[0],
    [presetId]
  );

  const photoWidthMm =
    presetId === "custom" ? Math.max(8, customUnitToMm(customW, customUnit)) : activePreset.widthMm;
  const photoHeightMm =
    presetId === "custom" ? Math.max(8, customUnitToMm(customH, customUnit)) : activePreset.heightMm;
  const photoWidthPx =
    presetId === "custom" && customUnit === "px"
      ? Math.max(40, Math.round(customW))
      : toPixels(photoWidthMm, "mm", PRINT_DPI);
  const photoHeightPx =
    presetId === "custom" && customUnit === "px"
      ? Math.max(40, Math.round(customH))
      : toPixels(photoHeightMm, "mm", PRINT_DPI);

  const activeImageUrl = useMemo(() => {
    if (cutoutMode === "ai" && aiCutoutUrl) return aiCutoutUrl;
    if (cutoutMode === "fallback" && fallbackCutoutUrl) return fallbackCutoutUrl;
    return originalUrl;
  }, [aiCutoutUrl, cutoutMode, fallbackCutoutUrl, originalUrl]);

  const handleFileSelect = (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    if (urlsRef.current.orig) URL.revokeObjectURL(urlsRef.current.orig);
    if (urlsRef.current.ai) URL.revokeObjectURL(urlsRef.current.ai);
    if (urlsRef.current.fb) URL.revokeObjectURL(urlsRef.current.fb);

    const nextOrig = URL.createObjectURL(file);
    urlsRef.current = { orig: nextOrig, ai: null, fb: null };

    setSourceFile(file);
    setOriginalUrl(nextOrig);
    setAiCutoutUrl(null);
    setFallbackCutoutUrl(null);
    setCutoutMode("original");
    setBgFallbackNotice(null);
    setErrorMessage(null);
    setZoom(1.05);
    setOffsetX(0);
    setOffsetY(0);
    setRotationDeg(0);
  };

  const renderSinglePhotoCanvas = useCallback(
    async (
      targetCanvas: HTMLCanvasElement,
      outW: number,
      outH: number,
      includeGuide: boolean
    ): Promise<void> => {
      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext("2d");
      if (!ctx) return;

      const stripH = enableNameDate ? Math.max(24, Math.round(outH * 0.165)) : 0;
      const photoAreaH = Math.max(20, outH - stripH);

      ctx.clearRect(0, 0, outW, outH);
      if (bgColor !== "transparent") {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, outW, photoAreaH);
      }

      if (activeImageUrl) {
        const img = await loadImageElement(activeImageUrl);
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const baseScale = Math.max(outW / iw, photoAreaH / ih);
        const drawScale = baseScale * zoom;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, outW, photoAreaH);
        ctx.clip();

        ctx.translate(
          outW / 2 + (offsetX / 100) * outW,
          photoAreaH / 2 + (offsetY / 100) * photoAreaH
        );
        ctx.rotate((rotationDeg * Math.PI) / 180);
        ctx.scale(drawScale, drawScale);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
        ctx.restore();
      }

      if (enableNameDate && stripH > 0) {
        ctx.save();
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, photoAreaH, outW, stripH);

        ctx.strokeStyle = "#CBD5E1";
        ctx.lineWidth = Math.max(1, Math.round(outH * 0.003));
        ctx.beginPath();
        ctx.moveTo(0, photoAreaH);
        ctx.lineTo(outW, photoAreaH);
        ctx.stroke();

        const hasName = stampName.trim().length > 0;
        const hasDate = stampDate.trim().length > 0;
        ctx.fillStyle = "#0F172A";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        if (hasName && hasDate) {
          const nameFontSize = Math.max(8, Math.round(stripH * 0.34));
          const dateFontSize = Math.max(7, Math.round(stripH * 0.29));
          ctx.font = `700 ${nameFontSize}px sans-serif`;
          ctx.fillText(stampName.trim().slice(0, 32), outW / 2, photoAreaH + stripH * 0.34, outW * 0.92);
          ctx.font = `600 ${dateFontSize}px sans-serif`;
          ctx.fillText(stampDate.trim().slice(0, 24), outW / 2, photoAreaH + stripH * 0.72, outW * 0.92);
        } else if (hasName || hasDate) {
          const label = (hasName ? stampName : stampDate).trim().slice(0, 32);
          const fontSize = Math.max(8, Math.round(stripH * 0.42));
          ctx.font = `700 ${fontSize}px sans-serif`;
          ctx.fillText(label, outW / 2, photoAreaH + stripH * 0.52, outW * 0.92);
        }
        ctx.restore();
      }

      if (borderStyle !== "none") {
        ctx.save();
        ctx.strokeStyle = borderStyle === "dark" ? "#1E293B" : "#CBD5E1";
        ctx.lineWidth = Math.max(1.5, Math.round(outW * 0.006));
        ctx.strokeRect(
          ctx.lineWidth / 2,
          ctx.lineWidth / 2,
          outW - ctx.lineWidth,
          outH - ctx.lineWidth
        );
        ctx.restore();
      }

      if (includeGuide) {
        ctx.save();
        ctx.strokeStyle = "rgba(37, 99, 235, 0.55)";
        ctx.lineWidth = Math.max(1.5, outW * 0.004);
        ctx.setLineDash([outW * 0.025, outW * 0.02]);
        ctx.beginPath();
        ctx.ellipse(outW / 2, photoAreaH * 0.45, outW * 0.27, photoAreaH * 0.31, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(16, 185, 129, 0.55)";
        ctx.beginPath();
        ctx.moveTo(outW * 0.18, photoAreaH * 0.42);
        ctx.lineTo(outW * 0.82, photoAreaH * 0.42);
        ctx.stroke();
        ctx.restore();
      }
    },
    [
      activeImageUrl,
      bgColor,
      borderStyle,
      enableNameDate,
      offsetX,
      offsetY,
      rotationDeg,
      stampDate,
      stampName,
      zoom,
    ]
  );

  // Sheet geometry calculation (supporting A4, 4x6, 5x7 and optional auto-rotate tiles for higher yield)
  const sheetLayout = useMemo(() => {
    const baseW = sheetSize === "a4" ? 210 : sheetSize === "5x7" ? 127 : 101.6;
    const baseH = sheetSize === "a4" ? 297 : sheetSize === "5x7" ? 177.8 : 152.4;
    const sheetW =
      sheetOrientation === "portrait" ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
    const sheetH =
      sheetOrientation === "portrait" ? Math.max(baseW, baseH) : Math.min(baseW, baseH);

    const usableW = Math.max(0, sheetW - marginMm * 2);
    const usableH = Math.max(0, sheetH - marginMm * 2);

    const uprightCols = Math.max(0, Math.floor((usableW + gapMm) / (photoWidthMm + gapMm)));
    const uprightRows = Math.max(0, Math.floor((usableH + gapMm) / (photoHeightMm + gapMm)));
    const uprightMax = uprightCols * uprightRows;

    const rotCols = Math.max(0, Math.floor((usableW + gapMm) / (photoHeightMm + gapMm)));
    const rotRows = Math.max(0, Math.floor((usableH + gapMm) / (photoWidthMm + gapMm)));
    const rotMax = rotCols * rotRows;

    const rotateTiles = autoRotateSheetTiles && rotMax > uprightMax;
    const tileW = rotateTiles ? photoHeightMm : photoWidthMm;
    const tileH = rotateTiles ? photoWidthMm : photoHeightMm;
    const cols = rotateTiles ? rotCols : uprightCols;
    const rows = rotateTiles ? rotRows : uprightRows;
    const maxCopies = cols * rows;
    const activeCopies = copyLimit > 0 ? Math.min(copyLimit, maxCopies) : maxCopies;

    const gridW = cols > 0 ? cols * tileW + (cols - 1) * gapMm : 0;
    const gridH = rows > 0 ? rows * tileH + (rows - 1) * gapMm : 0;
    const startX = (sheetW - gridW) / 2;
    const startY = (sheetH - gridH) / 2;

    return {
      sheetW,
      sheetH,
      tileW,
      tileH,
      rotateTiles,
      cols,
      rows,
      maxCopies,
      activeCopies,
      startX,
      startY,
    };
  }, [
    autoRotateSheetTiles,
    copyLimit,
    gapMm,
    marginMm,
    photoHeightMm,
    photoWidthMm,
    sheetOrientation,
    sheetSize,
  ]);

  useEffect(() => {
    if (!activeImageUrl) return;
    let cancelled = false;

    const updatePreviews = async () => {
      if (viewMode === "single" && singleCanvasRef.current) {
        const previewScale = Math.min(1, 520 / Math.max(photoWidthPx, photoHeightPx));
        await renderSinglePhotoCanvas(
          singleCanvasRef.current,
          Math.max(120, Math.round(photoWidthPx * previewScale)),
          Math.max(120, Math.round(photoHeightPx * previewScale)),
          showFaceGuide
        );
      }

      if (cancelled || viewMode !== "sheet" || !sheetCanvasRef.current) return;

      const baseTileCanvas = document.createElement("canvas");
      await renderSinglePhotoCanvas(
        baseTileCanvas,
        Math.min(520, photoWidthPx),
        Math.min(520, photoHeightPx),
        false
      );
      if (cancelled || !sheetCanvasRef.current) return;

      const sCanvas = sheetCanvasRef.current;
      const pxPerMm = 3.2;
      sCanvas.width = Math.round(sheetLayout.sheetW * pxPerMm);
      sCanvas.height = Math.round(sheetLayout.sheetH * pxPerMm);
      const sCtx = sCanvas.getContext("2d");
      if (!sCtx) return;

      sCtx.fillStyle = "#FFFFFF";
      sCtx.fillRect(0, 0, sCanvas.width, sCanvas.height);

      let placed = 0;
      for (let r = 0; r < sheetLayout.rows; r += 1) {
        for (let c = 0; c < sheetLayout.cols; c += 1) {
          if (placed >= sheetLayout.activeCopies) break;
          const x = (sheetLayout.startX + c * (sheetLayout.tileW + gapMm)) * pxPerMm;
          const y = (sheetLayout.startY + r * (sheetLayout.tileH + gapMm)) * pxPerMm;
          const w = sheetLayout.tileW * pxPerMm;
          const h = sheetLayout.tileH * pxPerMm;

          if (bgColor === "transparent") {
            sCtx.fillStyle = "#FFFFFF";
            sCtx.fillRect(x, y, w, h);
          }

          if (sheetLayout.rotateTiles) {
            sCtx.save();
            sCtx.translate(x + w / 2, y + h / 2);
            sCtx.rotate(Math.PI / 2);
            sCtx.drawImage(baseTileCanvas, -h / 2, -w / 2, h, w);
            sCtx.restore();
          } else {
            sCtx.drawImage(baseTileCanvas, x, y, w, h);
          }

          if (showCutMarks) {
            sCtx.strokeStyle = "#94A3B8";
            sCtx.lineWidth = 1;
            sCtx.strokeRect(x, y, w, h);
            const mark = 6;
            sCtx.beginPath();
            sCtx.moveTo(x - mark, y);
            sCtx.lineTo(x, y);
            sCtx.lineTo(x, y - mark);
            sCtx.moveTo(x + w + mark, y);
            sCtx.lineTo(x + w, y);
            sCtx.lineTo(x + w, y - mark);
            sCtx.moveTo(x - mark, y + h);
            sCtx.lineTo(x, y + h);
            sCtx.lineTo(x, y + h + mark);
            sCtx.moveTo(x + w + mark, y + h);
            sCtx.lineTo(x + w, y + h);
            sCtx.lineTo(x + w, y + h + mark);
            sCtx.stroke();
          }
          placed += 1;
        }
      }
    };

    void updatePreviews();
    return () => {
      cancelled = true;
    };
  }, [
    activeImageUrl,
    bgColor,
    gapMm,
    photoHeightPx,
    photoWidthPx,
    renderSinglePhotoCanvas,
    sheetLayout,
    showCutMarks,
    showFaceGuide,
    viewMode,
  ]);

  const handleRemoveBackground = async () => {
    if (!isBrowser() || !sourceFile || !originalUrl) return;
    setIsRemovingBg(true);
    setErrorMessage(null);
    setBgFallbackNotice(null);
    setBgProgressText("Loading browser AI segmentation runtime...");

    try {
      const { removeBackground } = await import("@imgly/background-removal");
      const resultBlob = await removeBackground(sourceFile, {
        model: "isnet_quint8",
        output: { format: "image/png" },
        progress: (key, current, total) => {
          if (total > 0) {
            const pct = Math.min(100, Math.round((current / total) * 100));
            setBgProgressText(
              `${key.includes("fetch") ? "Downloading AI model" : "Segmenting"} (${pct}%)`
            );
          }
        },
      });

      const nextAiUrl = URL.createObjectURL(resultBlob);
      if (urlsRef.current.ai) URL.revokeObjectURL(urlsRef.current.ai);
      urlsRef.current.ai = nextAiUrl;
      setAiCutoutUrl(nextAiUrl);
      setCutoutMode("ai");
      setBgProgressText("");
    } catch (err) {
      try {
        const fbUrl = await removeBackdropFallback(originalUrl, fallbackTolerance);
        if (urlsRef.current.fb) URL.revokeObjectURL(urlsRef.current.fb);
        urlsRef.current.fb = fbUrl;
        setFallbackCutoutUrl(fbUrl);
        setCutoutMode("fallback");
        const reason = err instanceof Error ? err.message : "AI model runtime unavailable";
        setBgFallbackNotice(
          `AI segmentation model could not be loaded (${reason}). Switched cleanly to offline Backdrop Color Removal — adjust tolerance below or switch back to Original.`
        );
      } catch {
        setErrorMessage("Could not remove background in this browser.");
      }
    } finally {
      setIsRemovingBg(false);
      setBgProgressText("");
    }
  };

  const handleUpdateFallbackTolerance = async (nextTol: number) => {
    setFallbackTolerance(nextTol);
    if (!originalUrl) return;
    try {
      const fbUrl = await removeBackdropFallback(originalUrl, nextTol);
      if (urlsRef.current.fb) URL.revokeObjectURL(urlsRef.current.fb);
      urlsRef.current.fb = fbUrl;
      setFallbackCutoutUrl(fbUrl);
      setCutoutMode("fallback");
    } catch {
      // ignore rapid slider noise
    }
  };

  const handleDownloadSingle = async (format: "image/jpeg" | "image/png") => {
    if (!isBrowser() || !sourceFile) return;
    const exportCanvas = document.createElement("canvas");
    await renderSinglePhotoCanvas(exportCanvas, photoWidthPx, photoHeightPx, false);

    if (format === "image/jpeg" && bgColor === "transparent") {
      const flat = document.createElement("canvas");
      flat.width = photoWidthPx;
      flat.height = photoHeightPx;
      const fCtx = flat.getContext("2d");
      if (fCtx) {
        fCtx.fillStyle = "#FFFFFF";
        fCtx.fillRect(0, 0, flat.width, flat.height);
        fCtx.drawImage(exportCanvas, 0, 0);
        const raw = await canvasToBlob(flat, "image/jpeg", 0.95);
        const tagged = await injectJpegDpi(raw, PRINT_DPI);
        downloadBlob(tagged, `${stripExtension(sourceFile.name)}-passport.jpg`);
        return;
      }
    }

    const raw = await canvasToBlob(
      exportCanvas,
      format,
      format === "image/jpeg" ? 0.95 : undefined
    );
    const tagged =
      format === "image/jpeg"
        ? await injectJpegDpi(raw, PRINT_DPI)
        : await injectPngDpi(raw, PRINT_DPI);
    const ext = format === "image/jpeg" ? "jpg" : "png";
    downloadBlob(tagged, `${stripExtension(sourceFile.name)}-passport.${ext}`);
  };

  const buildPrintableTileCanvas = async (): Promise<HTMLCanvasElement> => {
    const base = document.createElement("canvas");
    await renderSinglePhotoCanvas(base, photoWidthPx, photoHeightPx, false);

    const flat = document.createElement("canvas");
    flat.width = sheetLayout.rotateTiles ? photoHeightPx : photoWidthPx;
    flat.height = sheetLayout.rotateTiles ? photoWidthPx : photoHeightPx;
    const ctx = flat.getContext("2d");
    if (!ctx) return base;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, flat.width, flat.height);

    if (sheetLayout.rotateTiles) {
      ctx.translate(flat.width / 2, flat.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(base, -photoWidthPx / 2, -photoHeightPx / 2, photoWidthPx, photoHeightPx);
    } else {
      ctx.drawImage(base, 0, 0);
    }
    return flat;
  };

  const handleDownloadSheetPdf = async () => {
    if (!isBrowser() || !sourceFile || sheetLayout.activeCopies <= 0) return;
    setIsExportingSheet(true);
    setErrorMessage(null);

    try {
      const tileCanvas = await buildPrintableTileCanvas();
      const photoDataUrl = tileCanvas.toDataURL("image/jpeg", 0.95);

      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({
        orientation: sheetOrientation,
        unit: "mm",
        format:
          sheetSize === "a4"
            ? "a4"
            : sheetSize === "5x7"
              ? [127, 177.8]
              : [101.6, 152.4],
      });

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);

      let placed = 0;
      for (let r = 0; r < sheetLayout.rows; r += 1) {
        for (let c = 0; c < sheetLayout.cols; c += 1) {
          if (placed >= sheetLayout.activeCopies) break;
          const x = sheetLayout.startX + c * (sheetLayout.tileW + gapMm);
          const y = sheetLayout.startY + r * (sheetLayout.tileH + gapMm);
          doc.addImage(photoDataUrl, "JPEG", x, y, sheetLayout.tileW, sheetLayout.tileH);

          if (showCutMarks) {
            doc.rect(x, y, sheetLayout.tileW, sheetLayout.tileH);
            const m = 1.8;
            doc.line(x - m, y, x, y);
            doc.line(x, y - m, x, y);
            doc.line(x + sheetLayout.tileW, y, x + sheetLayout.tileW + m, y);
            doc.line(x + sheetLayout.tileW, y - m, x + sheetLayout.tileW, y);
            doc.line(x - m, y + sheetLayout.tileH, x, y + sheetLayout.tileH);
            doc.line(x, y + sheetLayout.tileH, x, y + sheetLayout.tileH + m);
            doc.line(
              x + sheetLayout.tileW,
              y + sheetLayout.tileH,
              x + sheetLayout.tileW + m,
              y + sheetLayout.tileH
            );
            doc.line(
              x + sheetLayout.tileW,
              y + sheetLayout.tileH,
              x + sheetLayout.tileW,
              y + sheetLayout.tileH + m
            );
          }
          placed += 1;
        }
      }

      doc.save(
        `${stripExtension(sourceFile.name)}-${sheetSize}-sheet-${sheetLayout.activeCopies}photos.pdf`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to generate PDF sheet.");
    } finally {
      setIsExportingSheet(false);
    }
  };

  const handleDownloadSheetImage = async (format: "image/jpeg" | "image/png") => {
    if (!isBrowser() || !sourceFile || sheetLayout.activeCopies <= 0) return;
    setIsExportingSheet(true);
    try {
      const tileCanvas = await buildPrintableTileCanvas();
      const tilePxW = tileCanvas.width;
      const tilePxH = tileCanvas.height;

      const fullCanvas = document.createElement("canvas");
      fullCanvas.width = toPixels(sheetLayout.sheetW, "mm", PRINT_DPI);
      fullCanvas.height = toPixels(sheetLayout.sheetH, "mm", PRINT_DPI);
      const ctx = fullCanvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);

      let placed = 0;
      for (let r = 0; r < sheetLayout.rows; r += 1) {
        for (let c = 0; c < sheetLayout.cols; c += 1) {
          if (placed >= sheetLayout.activeCopies) break;
          const x = toPixels(sheetLayout.startX + c * (sheetLayout.tileW + gapMm), "mm", PRINT_DPI);
          const y = toPixels(sheetLayout.startY + r * (sheetLayout.tileH + gapMm), "mm", PRINT_DPI);
          ctx.drawImage(tileCanvas, x, y, tilePxW, tilePxH);

          if (showCutMarks) {
            ctx.strokeStyle = "#94A3B8";
            ctx.lineWidth = 2;
            ctx.strokeRect(x, y, tilePxW, tilePxH);
            const mark = 18;
            ctx.beginPath();
            ctx.moveTo(x - mark, y);
            ctx.lineTo(x, y);
            ctx.lineTo(x, y - mark);
            ctx.moveTo(x + tilePxW + mark, y);
            ctx.lineTo(x + tilePxW, y);
            ctx.lineTo(x + tilePxW, y - mark);
            ctx.moveTo(x - mark, y + tilePxH);
            ctx.lineTo(x, y + tilePxH);
            ctx.lineTo(x, y + tilePxH + mark);
            ctx.moveTo(x + tilePxW + mark, y + tilePxH);
            ctx.lineTo(x + tilePxW, y + tilePxH);
            ctx.lineTo(x + tilePxW, y + tilePxH + mark);
            ctx.stroke();
          }
          placed += 1;
        }
      }

      const raw = await canvasToBlob(fullCanvas, format, format === "image/jpeg" ? 0.95 : undefined);
      const tagged =
        format === "image/jpeg"
          ? await injectJpegDpi(raw, PRINT_DPI)
          : await injectPngDpi(raw, PRINT_DPI);
      const ext = format === "image/jpeg" ? "jpg" : "png";
      downloadBlob(
        tagged,
        `${stripExtension(sourceFile.name)}-${sheetSize}-sheet-300dpi.${ext}`
      );
    } finally {
      setIsExportingSheet(false);
    }
  };

  return (
    <div className="space-y-6">
      {!sourceFile ? (
        <FileDropzone
          accept="image/jpeg,image/png,image/webp,image/*"
          onFilesSelected={handleFileSelect}
          title="Drop a portrait photo to make Passport & ID photos"
          subtitle="India Passport, PAN, Aadhaar, US/UK/EU Visa presets, background color picker, Name/Date stamp, and A4 / 4×6 / 5×7 printable sheets at 300 DPI."
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* Left Controls */}
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card xl:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{sourceFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {photoWidthMm.toFixed(1)}×{photoHeightMm.toFixed(1)}mm ({photoWidthPx}×
                  {photoHeightPx}px @ 300 DPI)
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                New Photo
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

            {/* Single Photo vs Print Sheet Mode Switch */}
            <div className="grid grid-cols-2 rounded-xl border border-studio-border bg-studio-bg p-1">
              <button
                type="button"
                onClick={() => setViewMode("single")}
                className={[
                  "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition",
                  viewMode === "single"
                    ? "bg-studio-surface text-indigo-700 shadow-sm dark:text-indigo-300"
                    : "text-studio-muted hover:text-studio-ink",
                ].join(" ")}
              >
                <UserSquare2 className="h-3.5 w-3.5" />
                Single Photo
              </button>
              <button
                type="button"
                onClick={() => setViewMode("sheet")}
                className={[
                  "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition",
                  viewMode === "sheet"
                    ? "bg-studio-surface text-indigo-700 shadow-sm dark:text-indigo-300"
                    : "text-studio-muted hover:text-studio-ink",
                ].join(" ")}
              >
                <Grid className="h-3.5 w-3.5" />
                Print Sheet ({sheetLayout.activeCopies})
              </button>
            </div>

            {/* Preset Picker */}
            <div>
              <label htmlFor="passport-preset" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                1. Country / Exam Size Preset
              </label>
              <select
                id="passport-preset"
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm font-medium text-studio-ink focus:border-indigo-500 focus:outline-none"
              >
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.countryNote}
                  </option>
                ))}
              </select>

              {presetId === "custom" && (
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">Unit</label>
                    <select
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value as DimensionUnit)}
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 text-xs font-semibold text-studio-ink"
                    >
                      <option value="mm">mm</option>
                      <option value="cm">cm</option>
                      <option value="inch">inch</option>
                      <option value="px">px</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">
                      Width ({customUnit})
                    </label>
                    <input
                      type="number"
                      step={customUnit === "px" ? 1 : 0.1}
                      min={1}
                      value={customW}
                      onChange={(e) => setCustomW(Number(e.target.value) || 35)}
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-sm font-mono text-studio-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">
                      Height ({customUnit})
                    </label>
                    <input
                      type="number"
                      step={customUnit === "px" ? 1 : 0.1}
                      min={1}
                      value={customH}
                      onChange={(e) => setCustomH(Number(e.target.value) || 45)}
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-sm font-mono text-studio-ink"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Background Removal */}
            <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/50 p-4 dark:border-sky-800/70 dark:bg-sky-950/35">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-sky-950 dark:text-sky-200">
                  2. Background Removal &amp; Color
                </span>
                {cutoutMode !== "original" && (
                  <button
                    type="button"
                    onClick={() => setCutoutMode("original")}
                    className="text-[11px] font-semibold text-sky-700 underline hover:text-sky-900 dark:text-sky-300 dark:hover:text-sky-100"
                  >
                    Use Original
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isRemovingBg}
                  onClick={() => void handleRemoveBackground()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {isRemovingBg ? "Removing..." : "Remove Background (AI)"}
                </button>
                <button
                  type="button"
                  disabled={isRemovingBg}
                  onClick={() => void handleUpdateFallbackTolerance(fallbackTolerance)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-studio-surface px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-50 dark:border-sky-700 dark:text-sky-200 dark:hover:bg-sky-900/40"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Backdrop Cut
                </button>
              </div>

              {bgProgressText && (
                <p className="font-mono text-[11px] font-medium text-sky-800 dark:text-sky-300">
                  {bgProgressText}
                </p>
              )}

              {bgFallbackNotice && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{bgFallbackNotice}</span>
                </div>
              )}

              {cutoutMode === "fallback" && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-sky-900 dark:text-sky-200">
                    <span>Offline Backdrop Tolerance</span>
                    <span className="font-mono font-bold">{fallbackTolerance}</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={120}
                    value={fallbackTolerance}
                    onChange={(e) => void handleUpdateFallbackTolerance(Number(e.target.value))}
                    className="w-full accent-sky-600"
                  />
                </div>
              )}

              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-sky-950 dark:text-sky-200">
                  Background Color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {BG_SWATCHES.map((swatch) => {
                    const active = bgColor === swatch.value;
                    return (
                      <button
                        key={swatch.value}
                        type="button"
                        onClick={() => setBgColor(swatch.value)}
                        title={swatch.label}
                        aria-label={`Background ${swatch.label}`}
                        className={[
                          "flex h-7 w-7 items-center justify-center rounded-lg border transition",
                          swatch.value === "transparent" ? "checkerboard-bg" : "",
                          active
                            ? "border-indigo-600 ring-2 ring-indigo-500/30"
                            : "border-studio-border",
                        ].join(" ")}
                        style={
                          swatch.value === "transparent"
                            ? undefined
                            : { backgroundColor: swatch.value }
                        }
                      >
                        {active && (
                          <Check
                            className={`h-3.5 w-3.5 ${swatch.value === "#DC2626" ? "text-white" : "text-indigo-700"}`}
                          />
                        )}
                      </button>
                    );
                  })}
                  <input
                    type="color"
                    aria-label="Custom background color"
                    value={bgColor === "transparent" ? "#ffffff" : bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="h-7 w-8 cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
                  />
                </div>
              </div>
            </div>

            {/* Optional Name & Date Stamp */}
            <div className="space-y-2.5 border-t border-studio-border pt-4">
              <label className="flex items-center justify-between text-xs font-semibold text-studio-ink">
                <span>3. Name &amp; Date Stamp (Exam Forms)</span>
                <input
                  type="checkbox"
                  checked={enableNameDate}
                  onChange={(e) => setEnableNameDate(e.target.checked)}
                  className="rounded border-slate-300 accent-indigo-600"
                />
              </label>
              {enableNameDate && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">Name</label>
                    <input
                      type="text"
                      value={stampName}
                      onChange={(e) => setStampName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">Date of Photo</label>
                    <input
                      type="text"
                      value={stampDate}
                      onChange={(e) => setStampDate(e.target.value)}
                      placeholder="DD-MM-YYYY"
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-mono text-studio-ink"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Framing Controls */}
            <div className="space-y-3 border-t border-studio-border pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-studio-ink">4. Framing &amp; Crop</span>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1.05);
                    setOffsetX(0);
                    setOffsetY(0);
                    setRotationDeg(0);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-studio-muted hover:text-studio-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-studio-muted">
                    <span>Zoom</span>
                    <span className="font-mono">{zoom.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={3}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-studio-muted">
                    <span>Tilt</span>
                    <span className="font-mono">{rotationDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={0.5}
                    value={rotationDeg}
                    onChange={(e) => setRotationDeg(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 font-medium text-studio-ink">
                  <input
                    type="checkbox"
                    checked={showFaceGuide}
                    onChange={(e) => setShowFaceGuide(e.target.checked)}
                    className="rounded border-slate-300 accent-indigo-600"
                  />
                  Head guide (preview only)
                </label>

                <select
                  aria-label="Photo border style"
                  value={borderStyle}
                  onChange={(e) => setBorderStyle(e.target.value as BorderStyle)}
                  className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-xs font-medium text-studio-ink"
                >
                  <option value="none">No border</option>
                  <option value="light">Thin grey border</option>
                  <option value="dark">Thin black border</option>
                </select>
              </div>
            </div>

            {/* Print Sheet Settings */}
            {viewMode === "sheet" && (
              <div className="space-y-3 border-t border-studio-border pt-4">
                <div className="flex items-center gap-2">
                  <Grid className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs font-bold text-studio-ink">
                    5. Printable Sheet Layout (300 DPI)
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "4x6" as SheetSize, label: "4 × 6 inch" },
                    { id: "5x7" as SheetSize, label: "5 × 7 inch" },
                    { id: "a4" as SheetSize, label: "A4 Paper" },
                  ].map((paper) => (
                    <button
                      key={paper.id}
                      type="button"
                      onClick={() => setSheetSize(paper.id)}
                      className={[
                        "rounded-xl border px-2 py-2 text-xs font-bold transition",
                        sheetSize === paper.id
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                          : "border-studio-border bg-studio-surface text-studio-muted",
                      ].join(" ")}
                    >
                      {paper.label}
                    </button>
                  ))}
                </div>

                <div>
                  <span className="mb-1.5 block text-[11px] font-semibold text-studio-muted">
                    Photo Count (max {sheetLayout.maxCopies} on current paper)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {COUNT_PILLS.map((count) => {
                      const active = copyLimit === count;
                      const label = count === 0 ? `Auto (${sheetLayout.maxCopies})` : `${count}`;
                      return (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setCopyLimit(count)}
                          className={[
                            "rounded-lg border px-2.5 py-1 text-xs font-bold transition",
                            active
                              ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                              : "border-studio-border bg-studio-bg text-studio-ink hover:bg-studio-elevated",
                          ].join(" ")}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">Orientation</label>
                    <select
                      value={sheetOrientation}
                      onChange={(e) => setSheetOrientation(e.target.value as SheetOrientation)}
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 text-xs font-medium text-studio-ink"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">Gap (mm)</label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={gapMm}
                      onChange={(e) => setGapMm(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 text-xs font-mono text-studio-ink"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-studio-muted">Margin (mm)</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={marginMm}
                      onChange={(e) => setMarginMm(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 text-xs font-mono text-studio-ink"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label className="inline-flex items-center gap-2 font-medium text-studio-ink">
                    <input
                      type="checkbox"
                      checked={showCutMarks}
                      onChange={(e) => setShowCutMarks(e.target.checked)}
                      className="rounded border-slate-300 accent-indigo-600"
                    />
                    Thin cutting border lines
                  </label>
                  <label className="inline-flex items-center gap-2 font-medium text-studio-ink">
                    <input
                      type="checkbox"
                      checked={autoRotateSheetTiles}
                      onChange={(e) => setAutoRotateSheetTiles(e.target.checked)}
                      className="rounded border-slate-300 accent-indigo-600"
                    />
                    Auto-rotate 90° for max fit
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Right Preview & Exports */}
          <div className="space-y-5 xl:col-span-7">
            {errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {errorMessage}
              </div>
            )}

            {viewMode === "single" ? (
              <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-studio-border px-4 py-3">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                      Single ID Photo Preview (300 DPI)
                    </span>
                    <p className="text-[11px] text-studio-muted">
                      Drag directly on the photo below to adjust framing
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadSingle("image/jpeg")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JPG
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSingle("image/png")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-xs font-bold text-studio-ink hover:bg-studio-elevated"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PNG
                    </button>
                  </div>
                </div>
                <div className="checkerboard-bg flex min-h-[380px] items-center justify-center p-6">
                  <canvas
                    ref={singleCanvasRef}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      dragStateRef.current = {
                        active: true,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: offsetX,
                        origY: offsetY,
                      };
                    }}
                    onPointerMove={(e) => {
                      if (!dragStateRef.current.active) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      const dxPct = ((e.clientX - dragStateRef.current.startX) / rect.width) * 100;
                      const dyPct = ((e.clientY - dragStateRef.current.startY) / rect.height) * 100;
                      setOffsetX(Math.max(-80, Math.min(80, dragStateRef.current.origX + dxPct)));
                      setOffsetY(Math.max(-80, Math.min(80, dragStateRef.current.origY + dyPct)));
                    }}
                    onPointerUp={() => {
                      dragStateRef.current.active = false;
                    }}
                    onPointerCancel={() => {
                      dragStateRef.current.active = false;
                    }}
                    className="max-h-[360px] w-auto cursor-grab rounded-lg border border-studio-border shadow-sm active:cursor-grabbing"
                  />
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-studio-border px-4 py-3">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                      Printable {sheetSize === "a4" ? "A4" : sheetSize === "5x7" ? "5×7 inch" : "4×6 inch"}{" "}
                      Sheet ({sheetLayout.activeCopies}{" "}
                      {sheetLayout.activeCopies === 1 ? "photo" : "photos"})
                    </span>
                    <p className="font-mono text-[11px] text-studio-muted">
                      {sheetLayout.cols} cols × {sheetLayout.rows} rows •{" "}
                      {sheetLayout.sheetW} × {sheetLayout.sheetH} mm • 300 DPI
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isExportingSheet || sheetLayout.activeCopies <= 0}
                      onClick={() => void handleDownloadSheetPdf()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      {isExportingSheet ? "Building..." : "Sheet PDF"}
                    </button>
                    <button
                      type="button"
                      disabled={isExportingSheet || sheetLayout.activeCopies <= 0}
                      onClick={() => void handleDownloadSheetImage("image/jpeg")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      JPG
                    </button>
                    <button
                      type="button"
                      disabled={isExportingSheet || sheetLayout.activeCopies <= 0}
                      onClick={() => void handleDownloadSheetImage("image/png")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PNG
                    </button>
                  </div>
                </div>
                <div className="flex min-h-[420px] items-center justify-center bg-studio-bg p-6">
                  {sheetLayout.activeCopies > 0 ? (
                    <canvas
                      ref={sheetCanvasRef}
                      className="max-h-[460px] w-auto rounded border border-studio-border bg-white shadow-md"
                    />
                  ) : (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      The photo size plus margins exceeds this sheet. Reduce margin/gap or switch
                      paper size.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
