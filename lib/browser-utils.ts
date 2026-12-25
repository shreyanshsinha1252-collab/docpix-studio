export function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / 1024 ** exponent;
  return `${value >= 100 || exponent === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exponent]}`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  if (!isBrowser()) return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

export function downloadBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType = "application/pdf"
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadBlob(new Blob([copy], { type: mimeType }), filename);
}

export function stripExtension(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot <= 0) return filename;
  return filename.slice(0, lastDot);
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  if (!isBrowser()) {
    return Promise.reject(new Error("Image loading requires a browser environment."));
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image file."));
    img.src = src;
  });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Unable to encode image as ${mimeType}.`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export interface ParsedPageRanges {
  pages: number[];
  error: string | null;
}

/**
 * Parses 1-indexed page ranges like "1-3, 5, 8-10" into ordered unique page numbers.
 */
export function parsePageRanges(
  raw: string,
  totalPages: number
): ParsedPageRanges {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { pages: [], error: "Enter one or more page numbers (for example: 1-3, 5)." };
  }
  if (totalPages <= 0) {
    return { pages: [], error: "The document has no pages." };
  }

  const seen = new Set<number>();
  const ordered: number[] = [];
  const parts = trimmed.split(",");

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.includes("-")) {
      const bounds = part.split("-").map((s) => s.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        return { pages: [], error: `Invalid range "${part}". Use formats like 2-5.` };
      }
      const start = Number.parseInt(bounds[0], 10);
      const end = Number.parseInt(bounds[1], 10);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return {
          pages: [],
          error: `Range "${part}" is outside the document page count (1–${totalPages}).`,
        };
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p)) {
          seen.add(p);
          ordered.push(p);
        }
      }
    } else {
      if (!/^\d+$/.test(part)) {
        return { pages: [], error: `Invalid page number "${part}".` };
      }
      const page = Number.parseInt(part, 10);
      if (page < 1 || page > totalPages) {
        return {
          pages: [],
          error: `Page ${page} is outside the document range (1–${totalPages}).`,
        };
      }
      if (!seen.has(page)) {
        seen.add(page);
        ordered.push(page);
      }
    }
  }

  if (ordered.length === 0) {
    return { pages: [], error: "No valid pages selected." };
  }

  return { pages: ordered, error: null };
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (Number.isNaN(value)) {
    return { r: 0, g: 0, b: 0 };
  }
  return {
    r: ((value >> 16) & 255) / 255,
    g: ((value >> 8) & 255) / 255,
    b: (value & 255) / 255,
  };
}
