"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, Download, RefreshCw, Trash2 } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import {
  canvasToBlob,
  downloadBlob,
  formatBytes,
  isBrowser,
  loadImageElement,
  stripExtension,
} from "@/lib/browser-utils";

type TargetImageMime = "image/jpeg" | "image/png" | "image/webp";

const TARGET_FORMATS: { mime: TargetImageMime; label: string; ext: string }[] = [
  { mime: "image/jpeg", label: "JPG", ext: "jpg" },
  { mime: "image/png", label: "PNG", ext: "png" },
  { mime: "image/webp", label: "WEBP", ext: "webp" },
];

interface QueuedImage {
  id: string;
  file: File;
  sourceUrl: string;
  width: number;
  height: number;
  convertedBlob: Blob | null;
  convertedUrl: string | null;
  error: string | null;
}

export function ImageConverterTool() {
  const [items, setItems] = useState<QueuedImage[]>([]);
  const [targetMime, setTargetMime] = useState<TargetImageMime>("image/webp");
  const [quality, setQuality] = useState<number>(88);
  const [matteColor, setMatteColor] = useState<string>("#ffffff");
  const [isConverting, setIsConverting] = useState<boolean>(false);

  const itemsRef = useRef<QueuedImage[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.sourceUrl);
        if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
      }
    };
  }, []);

  const convertItem = async (
    item: QueuedImage,
    mime: TargetImageMime,
    qPct: number,
    matte: string
  ): Promise<QueuedImage> => {
    try {
      const img = await loadImageElement(item.sourceUrl);
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");

      if (mime === "image/jpeg") {
        ctx.fillStyle = matte;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await canvasToBlob(
        canvas,
        mime,
        mime === "image/png" ? undefined : qPct / 100
      );
      if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
      return {
        ...item,
        width: w,
        height: h,
        convertedBlob: blob,
        convertedUrl: URL.createObjectURL(blob),
        error: null,
      };
    } catch (err) {
      return {
        ...item,
        convertedBlob: null,
        convertedUrl: null,
        error: err instanceof Error ? err.message : "Conversion failed.",
      };
    }
  };

  const handleFilesAdded = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    setIsConverting(true);

    const newEntries: QueuedImage[] = files.map((file, idx) => ({
      id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
      file,
      sourceUrl: URL.createObjectURL(file),
      width: 0,
      height: 0,
      convertedBlob: null,
      convertedUrl: null,
      error: null,
    }));

    const converted = await Promise.all(
      newEntries.map((entry) => convertItem(entry, targetMime, quality, matteColor))
    );

    setItems((prev) => [...prev, ...converted]);
    setIsConverting(false);
  };

  const reconvertAll = async (
    nextMime: TargetImageMime,
    nextQuality: number,
    nextMatte: string
  ) => {
    if (!isBrowser() || itemsRef.current.length === 0) return;
    setIsConverting(true);
    const updated = await Promise.all(
      itemsRef.current.map((entry) => convertItem(entry, nextMime, nextQuality, nextMatte))
    );
    setItems(updated);
    setIsConverting(false);
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.sourceUrl);
        if (target.convertedUrl) URL.revokeObjectURL(target.convertedUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearAll = () => {
    for (const item of items) {
      URL.revokeObjectURL(item.sourceUrl);
      if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
    }
    setItems([]);
  };

  const currentExt =
    TARGET_FORMATS.find((f) => f.mime === targetMime)?.ext ?? "jpg";

  const handleDownloadAllZip = async () => {
    if (!isBrowser() || items.length === 0) return;
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const usedNames = new Map<string, number>();

    for (const item of items) {
      if (!item.convertedBlob) continue;
      const base = stripExtension(item.file.name);
      const count = usedNames.get(base) ?? 0;
      usedNames.set(base, count + 1);
      const suffix = count > 0 ? `-${count + 1}` : "";
      zip.file(`${base}${suffix}.${currentExt}`, item.convertedBlob);
    }

    const zipBlob = await zip.generateAsync({ type: "blob" });
    downloadBlob(zipBlob, `docpix-converted-${currentExt}.zip`);
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Settings Panel */}
        <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-4">
          <div>
            <span className="mb-2 block text-xs font-semibold text-studio-ink">
              Convert To Format
            </span>
            <div className="grid grid-cols-3 gap-2">
              {TARGET_FORMATS.map((fmt) => (
                <button
                  key={fmt.mime}
                  type="button"
                  onClick={() => {
                    setTargetMime(fmt.mime);
                    void reconvertAll(fmt.mime, quality, matteColor);
                  }}
                  className={[
                    "rounded-xl border py-2.5 text-xs font-bold transition",
                    targetMime === fmt.mime
                      ? "border-violet-600 bg-violet-50 text-violet-800 dark:border-violet-500 dark:bg-violet-950/60 dark:text-violet-300"
                      : "border-studio-border bg-studio-surface text-studio-muted hover:text-studio-ink",
                  ].join(" ")}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="conv-quality" className="font-semibold text-studio-ink">
                Output Quality
              </label>
              <span className="font-mono font-bold text-violet-700 dark:text-violet-300">
                {targetMime === "image/png" ? "Lossless" : `${quality}%`}
              </span>
            </div>
            <input
              id="conv-quality"
              type="range"
              min={15}
              max={100}
              disabled={targetMime === "image/png"}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              onMouseUp={() => void reconvertAll(targetMime, quality, matteColor)}
              onTouchEnd={() => void reconvertAll(targetMime, quality, matteColor)}
              className="w-full accent-violet-600 disabled:opacity-40"
            />
          </div>

          {targetMime === "image/jpeg" && (
            <div className="flex items-center justify-between rounded-xl border border-studio-border bg-studio-bg px-3 py-2">
              <span className="text-xs font-medium text-studio-muted">
                Background matte (for PNG/WEBP alpha)
              </span>
              <input
                type="color"
                aria-label="JPG matte color"
                value={matteColor}
                onChange={(e) => {
                  setMatteColor(e.target.value);
                  void reconvertAll(targetMime, quality, e.target.value);
                }}
                className="h-7 w-10 cursor-pointer rounded border border-studio-border bg-studio-surface p-0.5"
              />
            </div>
          )}

          <button
            type="button"
            disabled={items.length === 0 || isConverting}
            onClick={() => void reconvertAll(targetMime, quality, matteColor)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-4 py-2 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isConverting ? "animate-spin" : ""}`} />
            Re-convert All ({items.length})
          </button>

          <FileDropzone
            accept="image/*"
            multiple
            compact
            onFilesSelected={(files) => void handleFilesAdded(files)}
            title="Add more images"
            subtitle="Batch JPG, PNG, WEBP, BMP, GIF, or SVG"
          />
        </div>

        {/* Queue & Results */}
        <div className="space-y-4 lg:col-span-8">
          {items.length === 0 ? (
            <FileDropzone
              accept="image/*"
              multiple
              onFilesSelected={(files) => void handleFilesAdded(files)}
              title="Drop images here to convert JPG ↔ PNG ↔ WEBP"
              subtitle="Select one or multiple images. Download individually or bundle into a ZIP."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-studio-border px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                  Converted Files ({items.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearAll}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-studio-muted hover:bg-studio-elevated hover:text-rose-600"
                  >
                    Clear All
                  </button>
                  {items.some((i) => i.convertedBlob !== null) && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadAllZip()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Download ZIP
                    </button>
                  )}
                </div>
              </div>

              <ul className="divide-y divide-studio-border">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={item.convertedUrl ?? item.sourceUrl}
                        alt={item.file.name}
                        className="checkerboard-bg h-14 w-14 shrink-0 rounded-xl border border-studio-border object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-studio-ink">
                          {stripExtension(item.file.name)}.{currentExt}
                        </p>
                        <p className="font-mono text-xs text-studio-muted">
                          {item.width} × {item.height} px • {formatBytes(item.file.size)} →{" "}
                          <strong className="text-violet-700 dark:text-violet-300">
                            {item.convertedBlob ? formatBytes(item.convertedBlob.size) : "..."}
                          </strong>
                        </p>
                        {item.error && (
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{item.error}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      {item.convertedBlob && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadBlob(
                              item.convertedBlob!,
                              `${stripExtension(item.file.name)}.${currentExt}`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-800 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200 dark:hover:bg-violet-900/50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Save .{currentExt}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="rounded-lg p-2 text-studio-muted hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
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
