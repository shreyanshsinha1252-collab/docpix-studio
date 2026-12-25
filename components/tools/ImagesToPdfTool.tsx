"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileImage, Trash2 } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBytes,
  formatBytes,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";

type PageFormat = "fit" | "a4" | "letter";
type OrientationMode = "auto" | "portrait" | "landscape";

interface QueuedPhoto {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

export function ImagesToPdfTool() {
  const [photos, setPhotos] = useState<QueuedPhoto[]>([]);
  const [pageFormat, setPageFormat] = useState<PageFormat>("a4");
  const [orientation, setOrientation] = useState<OrientationMode>("auto");
  const [marginPt, setMarginPt] = useState<number>(20);
  const [outputName, setOutputName] = useState<string>("images-bundle.pdf");

  const [isBuilding, setIsBuilding] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const photosRef = useRef<QueuedPhoto[]>([]);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  const handleFilesSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    const added: QueuedPhoto[] = [];
    for (let idx = 0; idx < files.length; idx += 1) {
      const file = files[idx];
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImageElement(url);
        added.push({
          id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
          file,
          previewUrl: url,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
        });
      } catch {
        URL.revokeObjectURL(url);
      }
    }

    setPhotos((prev) => {
      if (prev.length === 0 && added.length > 0) {
        setOutputName(`${stripExtension(added[0].file.name)}.pdf`);
      }
      return [...prev, ...added];
    });
  };

  const movePhoto = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= photos.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const found = prev.find((p) => p.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleBuildPdf = async () => {
    if (!isBrowser() || photos.length === 0) return;
    setIsBuilding(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.create();

      for (const item of photos) {
        let embedded;
        if (item.file.type === "image/jpeg" || item.file.type === "image/jpg") {
          const bytes = await item.file.arrayBuffer();
          embedded = await doc.embedJpg(bytes);
        } else if (item.file.type === "image/png") {
          const bytes = await item.file.arrayBuffer();
          embedded = await doc.embedPng(bytes);
        } else {
          // Convert WEBP / GIF / BMP / SVG cleanly to PNG bytes via canvas
          const img = await loadImageElement(item.previewUrl);
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas context unavailable.");
          ctx.drawImage(img, 0, 0);
          const pngBlob = await canvasToBlob(canvas, "image/png");
          embedded = await doc.embedPng(await pngBlob.arrayBuffer());
        }

        const imgW = embedded.width;
        const imgH = embedded.height;

        if (pageFormat === "fit") {
          const page = doc.addPage([imgW + marginPt * 2, imgH + marginPt * 2]);
          page.drawImage(embedded, {
            x: marginPt,
            y: marginPt,
            width: imgW,
            height: imgH,
          });
        } else {
          const baseW = pageFormat === "a4" ? 595.28 : 612;
          const baseH = pageFormat === "a4" ? 841.89 : 792;
          const isLandscape =
            orientation === "landscape" || (orientation === "auto" && imgW > imgH);
          const pageW = isLandscape ? baseH : baseW;
          const pageH = isLandscape ? baseW : baseH;

          const maxDrawW = Math.max(20, pageW - marginPt * 2);
          const maxDrawH = Math.max(20, pageH - marginPt * 2);
          const scale = Math.min(maxDrawW / imgW, maxDrawH / imgH);
          const drawW = imgW * scale;
          const drawH = imgH * scale;

          const page = doc.addPage([pageW, pageH]);
          page.drawImage(embedded, {
            x: (pageW - drawW) / 2,
            y: (pageH - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }
      }

      const outBytes = await doc.save({ useObjectStreams: true });
      const cleanName = outputName.trim().endsWith(".pdf")
        ? outputName.trim()
        : `${outputName.trim() || "images"}.pdf`;
      downloadBytes(outBytes, cleanName);
      setSuccessMessage(
        `Created PDF with ${photos.length} page(s) (${formatBytes(outBytes.byteLength)}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to convert images to PDF.");
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <FileDropzone
            accept="image/*"
            multiple
            compact={photos.length > 0}
            onFilesSelected={(files) => void handleFilesSelected(files)}
            title={photos.length > 0 ? "Add more images" : "Drop JPG, PNG, or WEBP images"}
            subtitle="Reorder images on the right to control PDF page sequence."
          />

          <div className="space-y-4 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-studio-ink">
                Page Size
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "a4" as PageFormat, label: "A4" },
                  { id: "letter" as PageFormat, label: "Letter" },
                  { id: "fit" as PageFormat, label: "Fit Image" },
                ].map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setPageFormat(fmt.id)}
                    className={[
                      "rounded-xl border py-2 text-xs font-bold transition",
                      pageFormat === fmt.id
                        ? "border-fuchsia-600 bg-fuchsia-50 text-fuchsia-800 dark:border-fuchsia-500 dark:bg-fuchsia-950/60 dark:text-fuchsia-200"
                        : "border-studio-border bg-studio-surface text-studio-muted",
                    ].join(" ")}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            {pageFormat !== "fit" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-studio-ink">
                  Orientation
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["auto", "portrait", "landscape"] as OrientationMode[]).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setOrientation(o)}
                      className={[
                        "rounded-xl border py-1.5 text-xs font-semibold capitalize transition",
                        orientation === o
                          ? "border-fuchsia-600 bg-fuchsia-50 text-fuchsia-800 dark:border-fuchsia-500 dark:bg-fuchsia-950/60 dark:text-fuchsia-200"
                          : "border-studio-border bg-studio-surface text-studio-muted",
                      ].join(" ")}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-semibold text-studio-ink">Page Margin</span>
                <span className="font-mono">{marginPt} pt</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                step={4}
                value={marginPt}
                onChange={(e) => setMarginPt(Number(e.target.value))}
                className="w-full accent-fuchsia-600"
              />
            </div>

            <div>
              <label htmlFor="img2pdf-name" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                Output Filename
              </label>
              <input
                id="img2pdf-name"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm text-studio-ink"
              />
            </div>

            <button
              type="button"
              disabled={photos.length === 0 || isBuilding}
              onClick={() => void handleBuildPdf()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
            >
              <FileImage className="h-4 w-4" />
              {isBuilding ? "Creating PDF..." : `Convert ${photos.length} Image(s) to PDF`}
            </button>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-8">
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}
          {successMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              {successMessage}
            </div>
          )}

          {photos.length === 0 ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-studio-border bg-studio-surface p-8 text-center shadow-card">
              <FileImage className="mb-3 h-10 w-10 text-studio-muted" />
              <p className="text-sm font-semibold text-studio-ink">No images queued yet</p>
              <p className="mt-1 max-w-sm text-xs text-studio-muted">
                Add photos or scanned pages to arrange them into an A4, Letter, or exact-fit PDF.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex items-center justify-between border-b border-studio-border px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                  Page Order ({photos.length} images)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    for (const p of photos) URL.revokeObjectURL(p.previewUrl);
                    setPhotos([]);
                  }}
                  className="text-xs font-semibold text-studio-muted hover:text-rose-600"
                >
                  Clear All
                </button>
              </div>
              <ul className="divide-y divide-studio-border">
                {photos.map((photo, idx) => (
                  <li key={photo.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-fuchsia-50 font-mono text-xs font-bold text-fuchsia-800 dark:bg-fuchsia-950/60 dark:text-fuchsia-200">
                        {idx + 1}
                      </span>
                      <img
                        src={photo.previewUrl}
                        alt={photo.file.name}
                        className="h-12 w-12 shrink-0 rounded-lg border border-studio-border object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-studio-ink">
                          {photo.file.name}
                        </p>
                        <p className="font-mono text-xs text-studio-muted">
                          {photo.width} × {photo.height} px • {formatBytes(photo.file.size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePhoto(idx, -1)}
                        aria-label={`Move ${photo.file.name} up`}
                        className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === photos.length - 1}
                        onClick={() => movePhoto(idx, 1)}
                        aria-label={`Move ${photo.file.name} down`}
                        className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePhoto(photo.id)}
                        aria-label={`Remove ${photo.file.name}`}
                        className="rounded-lg p-1.5 text-studio-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
