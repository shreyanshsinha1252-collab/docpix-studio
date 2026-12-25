export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024; // 50 MB

export type ConversionTargetFormat = "pdf" | "docx" | "pptx" | "xlsx";

/**
 * Checks whether a buffer begins with the Microsoft Compound File Binary (OLE2) magic signature
 * used by legacy .doc and .ppt binary files.
 */
export function isLegacyOleBinary(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  return sig.every((byte, idx) => bytes[idx] === byte);
}

export function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

export function validateDocumentFile(
  file: File,
  allowedExtensions: string[],
  maxBytes: number = MAX_DOCUMENT_BYTES
): string | null {
  if (file.size <= 0) {
    return "The selected file is empty.";
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return `File exceeds the ${mb} MB limit.`;
  }
  const ext = getFileExtension(file.name);
  if (!allowedExtensions.includes(ext)) {
    return `Unsupported file type ".${ext || "unknown"}". Expected: ${allowedExtensions
      .map((e) => `.${e}`)
      .join(", ")}.`;
  }
  return null;
}

export function hasExternalWorkerConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CONVERTER_API_URL?.trim());
}

export async function convertViaServerApi(
  file: File,
  targetFormat: ConversionTargetFormat
): Promise<Blob> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("target_format", targetFormat);

  const response = await fetch("/api/convert", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let message = `Conversion failed with HTTP ${response.status}.`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      const rawText = await response.text();
      if (rawText) message = rawText;
    }
    throw new Error(message);
  }

  return response.blob();
}
