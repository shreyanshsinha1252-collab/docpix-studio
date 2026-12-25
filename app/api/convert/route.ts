import { NextRequest, NextResponse } from "next/server";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const ALLOWED_INPUT_EXTENSIONS = new Set([
  "pdf",
  "doc",
  "docx",
  "ppt",
  "pptx",
  "xls",
  "xlsx",
  "odt",
  "odp",
  "ods",
]);
const ALLOWED_TARGETS = new Set(["pdf", "docx", "pptx", "xlsx"]);

const TARGET_MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const fileEntry = formData.get("file");
    const targetEntry = formData.get("target_format");

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Missing file upload field.", code: "MISSING_FILE" },
        { status: 400 }
      );
    }

    const targetFormat = typeof targetEntry === "string" ? targetEntry.trim().toLowerCase() : "";
    if (!ALLOWED_TARGETS.has(targetFormat)) {
      return NextResponse.json(
        { error: `Unsupported target format "${targetFormat}".`, code: "INVALID_TARGET" },
        { status: 400 }
      );
    }

    if (fileEntry.size <= 0) {
      return NextResponse.json(
        { error: "Uploaded file is empty.", code: "EMPTY_FILE" },
        { status: 400 }
      );
    }

    if (fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 50 MB server conversion limit.", code: "FILE_TOO_LARGE" },
        { status: 413 }
      );
    }

    const ext = fileEntry.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_INPUT_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        { error: `Unsupported input extension ".${ext}".`, code: "UNSUPPORTED_EXTENSION" },
        { status: 400 }
      );
    }

    const workerUrl =
      process.env.CONVERTER_API_URL?.trim() ||
      process.env.NEXT_PUBLIC_CONVERTER_API_URL?.trim() ||
      "";

    if (!workerUrl) {
      return NextResponse.json(
        {
          code: "WORKER_NOT_CONFIGURED",
          error:
            "No external LibreOffice worker is configured (CONVERTER_API_URL / NEXT_PUBLIC_CONVERTER_API_URL). Modern .docx, .pptx, and .pdf files convert directly in your browser; legacy .doc/.ppt or full LibreOffice fidelity requires an external worker.",
        },
        { status: 501 }
      );
    }

    const upstreamForm = new FormData();
    upstreamForm.append("file", fileEntry, fileEntry.name);
    upstreamForm.append("target_format", targetFormat);

    const upstreamResponse = await fetch(`${workerUrl.replace(/\/$/, "")}/convert`, {
      method: "POST",
      body: upstreamForm,
      signal: AbortSignal.timeout(120_000),
    });

    if (!upstreamResponse.ok) {
      const upstreamError = await upstreamResponse.text();
      return NextResponse.json(
        {
          code: "WORKER_ERROR",
          error: upstreamError || `Worker returned HTTP ${upstreamResponse.status}.`,
        },
        { status: upstreamResponse.status >= 400 ? upstreamResponse.status : 502 }
      );
    }

    const resultBuffer = await upstreamResponse.arrayBuffer();
    const baseName = fileEntry.name.replace(/\.[^.]+$/, "") || "converted";
    const mimeType = TARGET_MIME_MAP[targetFormat] ?? "application/octet-stream";

    return new NextResponse(resultBuffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `attachment; filename="${baseName}.${targetFormat}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Conversion worker request failed.";
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: message },
      { status: 500 }
    );
  }
}
