export type DimensionUnit = "px" | "cm" | "mm" | "inch";

export function toPixels(value: number, unit: DimensionUnit, dpi: number): number {
  const safeDpi = Math.max(1, dpi);
  switch (unit) {
    case "px":
      return Math.round(value);
    case "inch":
      return Math.round(value * safeDpi);
    case "cm":
      return Math.round((value / 2.54) * safeDpi);
    case "mm":
      return Math.round((value / 25.4) * safeDpi);
  }
}

export function fromPixels(pixels: number, unit: DimensionUnit, dpi: number): number {
  const safeDpi = Math.max(1, dpi);
  switch (unit) {
    case "px":
      return Math.round(pixels);
    case "inch":
      return Number((pixels / safeDpi).toFixed(2));
    case "cm":
      return Number(((pixels / safeDpi) * 2.54).toFixed(2));
    case "mm":
      return Number(((pixels / safeDpi) * 25.4).toFixed(1));
  }
}

/**
 * Sets JFIF APP0 DPI metadata on a JPEG blob (or inserts an APP0 segment right after SOI).
 */
export async function injectJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  const clampedDpi = Math.min(65535, Math.max(1, Math.round(dpi)));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return blob;
  }

  // Check if APP0 JFIF marker (FF E0 ... 'JFIF\0') is immediately after SOI
  if (
    bytes.length >= 18 &&
    bytes[2] === 0xff &&
    bytes[3] === 0xe0 &&
    bytes[6] === 0x4a &&
    bytes[7] === 0x46 &&
    bytes[8] === 0x49 &&
    bytes[9] === 0x46 &&
    bytes[10] === 0x00
  ) {
    const out = bytes.slice();
    out[13] = 1; // units = pixels per inch
    out[14] = (clampedDpi >> 8) & 0xff;
    out[15] = clampedDpi & 0xff;
    out[16] = (clampedDpi >> 8) & 0xff;
    out[17] = clampedDpi & 0xff;
    return new Blob([out], { type: "image/jpeg" });
  }

  // Insert standard 18-byte JFIF APP0 header after SOI (FF D8)
  const app0 = new Uint8Array([
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    0x01, // pixels per inch
    (clampedDpi >> 8) & 0xff,
    clampedDpi & 0xff,
    (clampedDpi >> 8) & 0xff,
    clampedDpi & 0xff,
    0x00,
    0x00,
  ]);
  const out = new Uint8Array(bytes.length + app0.length);
  out.set(bytes.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(bytes.subarray(2), 2 + app0.length);
  return new Blob([out], { type: "image/jpeg" });
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Inserts or replaces the PNG pHYs chunk (pixels per meter) so desktop/print apps read the target DPI.
 */
export async function injectPngDpi(blob: Blob, dpi: number): Promise<Blob> {
  const pixelsPerMeter = Math.max(1, Math.round(dpi / 0.0254));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 33 || pngSig.some((v, idx) => bytes[idx] !== v)) {
    return blob;
  }

  // Build pHYs chunk (4 + 4 + 9 + 4 = 21 bytes)
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9); // length
  chunk[4] = 0x70; // p
  chunk[5] = 0x48; // H
  chunk[6] = 0x59; // Y
  chunk[7] = 0x73; // s
  view.setUint32(8, pixelsPerMeter);
  view.setUint32(12, pixelsPerMeter);
  chunk[16] = 1; // meter unit
  view.setUint32(17, crc32(chunk.subarray(4, 17)));

  // Strip any existing pHYs chunk and insert right after IHDR (starts at byte 8, length = 8 + 4 + 13 + 4 = 33)
  const ihdrEnd = 33;
  const parts: Uint8Array[] = [bytes.subarray(0, ihdrEnd), chunk];
  let offset = ihdrEnd;
  const srcView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  while (offset + 12 <= bytes.length) {
    const len = srcView.getUint32(offset);
    const totalChunk = 12 + len;
    if (offset + totalChunk > bytes.length) {
      return blob;
    }
    const isPhys =
      bytes[offset + 4] === 0x70 &&
      bytes[offset + 5] === 0x48 &&
      bytes[offset + 6] === 0x59 &&
      bytes[offset + 7] === 0x73;
    if (!isPhys) {
      parts.push(bytes.subarray(offset, offset + totalChunk));
    }
    offset += totalChunk;
  }

  const totalLen = parts.reduce((acc, part) => acc + part.length, 0);
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return new Blob([out], { type: "image/png" });
}
