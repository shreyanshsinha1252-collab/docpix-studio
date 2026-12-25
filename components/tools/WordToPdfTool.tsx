"use client";

import { useState } from "react";
import { AlertTriangle, Download, FileCheck2, Info, Server } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBytes, downloadBlob, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";
import { convertDocxToPdf, type DocxConversionResult } from "@/lib/office/docx-to-pdf";
import {
  convertViaServerApi,
  getFileExtension,
  hasExternalWorkerConfigured,
  isLegacyOleBinary,
  MAX_DOCUMENT_BYTES,
  validateDocumentFile,
} from "@/lib/office/worker-client";

export function WordToPdfTool() {
  const workerAvailable = hasExternalWorkerConfigured();

  const [wordFile, setWordFile] = useState<File | null>(null);
  const [isLegacyDoc, setIsLegacyDoc] = useState<boolean>(false);
  const [result, setResult] = useState<DocxConversionResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    const validationError = validateDocumentFile(file, ["docx", "doc"], MAX_DOCUMENT_BYTES);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setResult(null);
    setWordFile(file);
    setIsProcessing(true);
    setProgressText("Inspecting Word file...");

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const ext = getFileExtension(file.name);
      const legacy = ext === "doc" || isLegacyOleBinary(bytes);
      setIsLegacyDoc(legacy);

      if (legacy) {
        if (workerAvailable) {
          setProgressText("Legacy .doc detected — converting via LibreOffice worker...");
          const pdfBlob = await convertViaServerApi(file, "pdf");
          const outName = `${stripExtension(file.name)}.pdf`;
          downloadBlob(pdfBlob, outName);
          setStatusMessage(`Converted legacy .doc via worker: ${outName} (${formatBytes(pdfBlob.size)}).`);
        } else {
          setErrorMessage(
            "Legacy binary .doc files require LibreOffice on an external conversion worker (NEXT_PUBLIC_CONVERTER_API_URL). Please re-save as .docx in Word / Google Docs for instant 100% browser conversion."
          );
        }
        return;
      }

      const parsed = await convertDocxToPdf(bytes, (msg) => setProgressText(msg));
      setResult(parsed);
      setStatusMessage(
        `Parsed ${parsed.blocks.length} document block(s), ${parsed.tableCount} table(s), and ${parsed.imageCount} embedded image(s). Ready to download PDF.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not convert Word document.");
    } finally {
      setIsProcessing(false);
      setProgressText("");
    }
  };

  const handleDownloadPdf = () => {
    if (!result || !wordFile) return;
    downloadBytes(result.pdfBytes, `${stripExtension(wordFile.name)}.pdf`, "application/pdf");
  };

  const handleConvertViaWorker = async () => {
    if (!wordFile) return;
    setIsProcessing(true);
    setErrorMessage(null);
    setProgressText("Converting via LibreOffice worker...");
    try {
      const pdfBlob = await convertViaServerApi(wordFile, "pdf");
      const outName = `${stripExtension(wordFile.name)}.pdf`;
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
      {!wordFile ? (
        <FileDropzone
          accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
          onFilesSelected={(files) => void handleFileSelected(files)}
          title="Drop a Word file (.docx or .doc) to convert to PDF"
          subtitle="Modern .docx files convert 100% in your browser preserving headings, fonts, tables, lists, and images (max 50 MB)."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-studio-border pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-studio-ink">{wordFile.name}</p>
                <p className="font-mono text-xs text-studio-muted">
                  {formatBytes(wordFile.size)}
                  {result ? ` • PDF output: ${formatBytes(result.pdfBytes.byteLength)}` : ""}
                </p>
              </div>
              <label className="cursor-pointer rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-ink hover:bg-studio-elevated">
                Change File
                <input
                  type="file"
                  accept=".docx,.doc"
                  onChange={(e) => {
                    if (e.target.files) void handleFileSelected(Array.from(e.target.files));
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            {result && (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                  <span className="block text-[11px] font-semibold text-studio-muted">Blocks</span>
                  <span className="font-mono text-base font-bold text-studio-ink">
                    {result.blocks.length}
                  </span>
                </div>
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                  <span className="block text-[11px] font-semibold text-studio-muted">Tables</span>
                  <span className="font-mono text-base font-bold text-studio-ink">
                    {result.tableCount}
                  </span>
                </div>
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                  <span className="block text-[11px] font-semibold text-studio-muted">Images</span>
                  <span className="font-mono text-base font-bold text-studio-ink">
                    {result.imageCount}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {!isLegacyDoc && (
                <button
                  type="button"
                  disabled={!result || isProcessing}
                  onClick={handleDownloadPdf}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {isProcessing ? progressText || "Converting..." : "Download PDF"}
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

            {isLegacyDoc && !workerAvailable && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Legacy <code className="font-mono">.doc</code> requires{" "}
                  <code className="font-mono">NEXT_PUBLIC_CONVERTER_API_URL</code>. Convert to{" "}
                  <code className="font-mono">.docx</code> for instant browser conversion.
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
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <p>
                Parses OOXML paragraphs, headings, fonts, tables, lists, and embedded media directly
                in your browser and exports a selectable vector PDF.
              </p>
            </div>
          </div>

          {/* Live Document Preview */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                Document Structure Preview
              </span>
              <FileCheck2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </div>

            <div className="max-h-[560px] overflow-y-auto rounded-xl border border-studio-border bg-white p-6 text-slate-900 shadow-inner">
              {isProcessing ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  {progressText || "Parsing Word document..."}
                </p>
              ) : result ? (
                <div className="space-y-2.5">
                  {result.blocks.map((block, bIdx) => {
                    if (block.kind === "paragraph") {
                      const hasText = block.runs.some((r) => r.text.trim().length > 0);
                      return (
                        <div key={bIdx} style={{ textAlign: block.align }} className="space-y-2">
                          {block.images.map((img, iIdx) => (
                            <img
                              key={iIdx}
                              src={img.dataUrl}
                              alt="Embedded Word media"
                              className="inline-block max-h-60 w-auto rounded border border-slate-200"
                            />
                          ))}
                          {hasText && (
                            <p
                              className={
                                block.headingLevel === 1
                                  ? "text-xl font-bold tracking-tight"
                                  : block.headingLevel === 2
                                    ? "text-lg font-bold"
                                    : block.headingLevel === 3
                                      ? "text-base font-semibold"
                                      : "text-sm leading-relaxed"
                              }
                            >
                              {block.bulletPrefix && (
                                <span className="mr-1.5 font-semibold">{block.bulletPrefix}</span>
                              )}
                              {block.runs.map((run, rIdx) => (
                                <span
                                  key={rIdx}
                                  style={{
                                    color: run.colorHex,
                                    fontWeight: run.bold ? 700 : undefined,
                                    fontStyle: run.italic ? "italic" : undefined,
                                    textDecoration: run.underline ? "underline" : undefined,
                                  }}
                                >
                                  {run.text}
                                </span>
                              ))}
                            </p>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div key={bIdx} className="overflow-x-auto py-1">
                        <table className="w-full border-collapse border border-slate-300 text-xs">
                          <tbody>
                            {block.rows.map((row, rIdx) => (
                              <tr key={rIdx} className={rIdx === 0 ? "bg-slate-100 font-semibold" : ""}>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    style={cell.fillHex ? { backgroundColor: cell.fillHex } : undefined}
                                    className="border border-slate-300 px-2.5 py-1.5 align-top"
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
              ) : (
                <p className="py-12 text-center text-xs text-slate-500">
                  Upload a .docx file to preview its extracted layout.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
