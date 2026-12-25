"use client";

import { useState } from "react";
import { AlertTriangle, Download, FileUp, Info, Server } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBlob, downloadBytes, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { convertPptxToPdf, type PptxConversionResult } from "@/lib/office/pptx-to-pdf";
import {
  convertViaServerApi,
  getFileExtension,
  hasExternalWorkerConfigured,
  isLegacyOleBinary,
  MAX_DOCUMENT_BYTES,
  validateDocumentFile,
} from "@/lib/office/worker-client";

export function PptxToPdfTool() {
  const workerAvailable = hasExternalWorkerConfigured();

  const [pptFile, setPptFile] = useState<File | null>(null);
  const [isLegacyPpt, setIsLegacyPpt] = useState<boolean>(false);
  const [result, setResult] = useState<PptxConversionResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    const validationError = validateDocumentFile(file, ["pptx", "ppt"], MAX_DOCUMENT_BYTES);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setResult(null);
    setPptFile(file);
    setIsProcessing(true);
    setProgressText("Reading presentation archive...");

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const ext = getFileExtension(file.name);
      const legacy = ext === "ppt" || isLegacyOleBinary(bytes);
      setIsLegacyPpt(legacy);

      if (legacy) {
        if (workerAvailable) {
          setProgressText("Legacy .ppt detected — converting via LibreOffice worker...");
          const pdfBlob = await convertViaServerApi(file, "pdf");
          const outName = `${stripExtension(file.name)}.pdf`;
          downloadBlob(pdfBlob, outName);
          setStatusMessage(`Converted legacy .ppt via worker: ${outName} (${formatBytes(pdfBlob.size)}).`);
        } else {
          setErrorMessage(
            "Legacy binary .ppt files require LibreOffice on an external conversion worker (NEXT_PUBLIC_CONVERTER_API_URL). Please re-save as .pptx in PowerPoint / Google Slides for instant 100% browser conversion."
          );
        }
        return;
      }

      const parsed = await convertPptxToPdf(bytes, (msg) => setProgressText(msg));
      setResult(parsed);
      setStatusMessage(
        `Parsed ${parsed.slides.length} slide(s) (${Math.round(parsed.widthMm)}×${Math.round(parsed.heightMm)} mm). Ready to download PDF.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not convert PowerPoint file.");
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  const handleDownloadPdf = () => {
    if (!result || !pptFile) return;
    downloadBytes(result.pdfBytes, `${stripExtension(pptFile.name)}.pdf`, "application/pdf");
  };

  const handleConvertViaWorker = async () => {
    if (!pptFile) return;
    setIsProcessing(true);
    setErrorMessage(null);
    setProgressText("Converting via LibreOffice worker...");
    try {
      const pdfBlob = await convertViaServerApi(pptFile, "pdf");
      const outName = `${stripExtension(pptFile.name)}.pdf`;
      downloadBlob(pdfBlob, outName);
      setStatusMessage(`Converted via worker: ${outName} (${formatBytes(pdfBlob.size)}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Worker conversion failed.");
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  return (
    <div className="space-y-6">
      {!pptFile ? (
        <FileDropzone
          accept=".pptx,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a PowerPoint file (.pptx or .ppt) to convert to PDF"
          subtitle="Preserves slide aspect ratio, theme colors, shapes, tables, text styles, and embedded images in your browser (max 50 MB)."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{pptFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {formatBytes(pptFile.size)}
                  {result ? ` • ${result.slides.length} slides • PDF: ${formatBytes(result.pdfBytes.byteLength)}` : ""}
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                Change File
                <input
                  type="file"
                  accept=".pptx,.ppt"
                  onChange={(e) => {
                    if (e.target.files) void handleFileSelected(Array.from(e.target.files));
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="space-y-2.5">
              {!isLegacyPpt && (
                <button
                  type="button"
                  disabled={!result || isProcessing}
                  onClick={handleDownloadPdf}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {isProcessing ? progressText || "Converting..." : "Download PDF Slides"}
                </button>
              )}

              {workerAvailable && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleConvertViaWorker()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-4 py-2.5 text-xs font-bold text-studio-ink hover:bg-studio-elevated disabled:opacity-50"
                >
                  <Server className="h-3.5 w-3.5" />
                  Convert via LibreOffice Worker (/api/convert)
                </button>
              )}
            </div>

            {isLegacyPpt && !workerAvailable && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Legacy <code className="font-mono">.ppt</code> requires{" "}
                  <code className="font-mono">NEXT_PUBLIC_CONVERTER_API_URL</code>. Re-save as{" "}
                  <code className="font-mono">.pptx</code> for instant browser conversion.
                </span>
              </div>
            )}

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

            <div className="flex items-start gap-2 rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <p>
                Reads slide geometry, theme palettes, shapes, tables, and embedded images from{" "}
                <code className="font-mono">.pptx</code> directly in your browser.
              </p>
            </div>
          </div>

          {/* Slide Layout Previews */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                Slide Layout Previews ({result?.slides.length ?? 0})
              </span>
              <FileUp className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            </div>

            {isProcessing ? (
              <div className="flex min-h-[260px] items-center justify-center text-sm text-studio-muted">
                {progressText || "Rendering slides..."}
              </div>
            ) : result ? (
              <div className="grid max-h-[600px] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
                {result.slides.map((slide) => (
                  <div key={slide.slideNumber} className="space-y-1.5">
                    <div
                      className="relative w-full overflow-hidden rounded-lg border border-studio-border shadow-sm"
                      style={{
                        aspectRatio: `${slide.widthMm} / ${slide.heightMm}`,
                        backgroundColor: slide.backgroundHex,
                      }}
                    >
                      {slide.backgroundImage && (
                        <img
                          src={slide.backgroundImage.dataUrl}
                          alt=""
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      )}
                      {slide.elements.map((el, eIdx) => {
                        const left = `${(el.xMm / slide.widthMm) * 100}%`;
                        const top = `${(el.yMm / slide.heightMm) * 100}%`;
                        const width = `${(el.wMm / slide.widthMm) * 100}%`;
                        const height = `${(el.hMm / slide.heightMm) * 100}%`;

                        if (el.kind === "image") {
                          return (
                            <img
                              key={eIdx}
                              src={el.dataUrl}
                              alt="Slide graphic"
                              style={{ left, top, width, height }}
                              className="absolute object-contain"
                            />
                          );
                        }
                        if (el.kind === "shape") {
                          return (
                            <div
                              key={eIdx}
                              style={{
                                left,
                                top,
                                width,
                                height,
                                backgroundColor: el.fillHex ?? undefined,
                                border: el.strokeHex ? `1px solid ${el.strokeHex}` : undefined,
                                borderRadius:
                                  el.shapeType === "ellipse"
                                    ? "9999px"
                                    : el.shapeType === "roundRect"
                                      ? "6px"
                                      : undefined,
                              }}
                              className="absolute overflow-hidden p-1"
                            >
                              {el.paragraphs.map((p, pIdx) => (
                                <p
                                  key={pIdx}
                                  style={{
                                    textAlign: p.align,
                                    color: p.runs[0]?.colorHex ?? "#111827",
                                    fontWeight: p.runs[0]?.bold ? 700 : 400,
                                    fontStyle: p.runs[0]?.italic ? "italic" : "normal",
                                  }}
                                  className="truncate text-[9px] leading-tight"
                                >
                                  {p.bullet ? "• " : ""}
                                  {p.runs.map((r) => r.text).join("")}
                                </p>
                              ))}
                            </div>
                          );
                        }
                        return (
                          <div
                            key={eIdx}
                            style={{ left, top, width, height }}
                            className="absolute overflow-hidden border border-slate-300 bg-white/95 text-[8px] text-slate-900"
                          >
                            <table className="h-full w-full border-collapse">
                              <tbody>
                                {el.rows.slice(0, 5).map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {row.slice(0, 5).map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        style={
                                          cell.fillHex ? { backgroundColor: cell.fillHex } : undefined
                                        }
                                        className="truncate border border-slate-300 px-1"
                                      >
                                        {cell.paragraphs
                                          .map((p) => p.runs.map((r) => r.text).join(""))
                                          .join(" ")}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-center font-mono text-[11px] font-semibold text-studio-muted">
                      Slide {slide.slideNumber}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-12 text-center text-xs text-studio-muted">
                Upload a .pptx file to inspect slides and export to PDF.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
