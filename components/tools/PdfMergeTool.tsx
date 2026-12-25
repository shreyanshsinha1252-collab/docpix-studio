"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Combine, FileText, Trash2 } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBytes, formatBytes, isBrowser, stripExtension } from "@/lib/browser-utils";

interface PdfQueueEntry {
  id: string;
  file: File;
  bytes: Uint8Array;
  pageCount: number;
}

export function PdfMergeTool() {
  const [entries, setEntries] = useState<PdfQueueEntry[]>([]);
  const [outputName, setOutputName] = useState<string>("merged-document.pdf");
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);
  const [isMerging, setIsMerging] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleFilesSelected = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    setIsLoadingFiles(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { PDFDocument } = await import("pdf-lib");
      const loaded: PdfQueueEntry[] = [];

      for (let idx = 0; idx < files.length; idx += 1) {
        const file = files[idx];
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        loaded.push({
          id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
          file,
          bytes,
          pageCount: doc.getPageCount(),
        });
      }

      setEntries((prev) => {
        const next = [...prev, ...loaded];
        if (prev.length === 0 && loaded.length > 0) {
          setOutputName(`${stripExtension(loaded[0].file.name)}-merged.pdf`);
        }
        return next;
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Failed to read PDF: ${err.message}`
          : "One or more selected files could not be opened as PDF."
      );
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const moveEntry = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= entries.length) return;
    setEntries((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeEntry = (id: string) => {
    setEntries((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMerge = async () => {
    if (!isBrowser() || entries.length < 2) return;
    setIsMerging(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const { PDFDocument } = await import("pdf-lib");
      const mergedPdf = await PDFDocument.create();

      for (const entry of entries) {
        const srcDoc = await PDFDocument.load(entry.bytes, { ignoreEncryption: true });
        const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const page of copiedPages) {
          mergedPdf.addPage(page);
        }
      }

      const mergedBytes = await mergedPdf.save({ useObjectStreams: true });
      const cleanName = outputName.trim().endsWith(".pdf")
        ? outputName.trim()
        : `${outputName.trim() || "merged"}.pdf`;
      downloadBytes(mergedBytes, cleanName, "application/pdf");
      setSuccessMessage(
        `Merged ${entries.length} PDFs (${mergedPdf.getPageCount()} pages, ${formatBytes(mergedBytes.byteLength)}).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not merge selected PDF documents."
      );
    } finally {
      setIsMerging(false);
    }
  };

  const totalPages = entries.reduce((sum, e) => sum + e.pageCount, 0);
  const totalInputBytes = entries.reduce((sum, e) => sum + e.file.size, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <FileDropzone
            accept="application/pdf,.pdf"
            multiple
            compact={entries.length > 0}
            disabled={isLoadingFiles}
            onFilesSelected={(files) => void handleFilesSelected(files)}
            title={entries.length > 0 ? "Add more PDFs" : "Drop PDF files to merge"}
            subtitle="Select 2 or more PDF files. Reorder them on the right before merging."
          />

          <div className="space-y-4 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card">
            <div>
              <label htmlFor="merge-filename" className="mb-1.5 block text-xs font-semibold text-studio-ink">
                Output Filename
              </label>
              <input
                id="merge-filename"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-sm text-studio-ink focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="rounded-xl bg-studio-bg p-3 text-xs text-studio-muted">
              <div className="flex justify-between">
                <span>Queued files:</span>
                <strong className="font-mono text-studio-ink">{entries.length}</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Total pages:</span>
                <strong className="font-mono text-studio-ink">{totalPages}</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Combined input size:</span>
                <strong className="font-mono text-studio-ink">{formatBytes(totalInputBytes)}</strong>
              </div>
            </div>

            <button
              type="button"
              disabled={entries.length < 2 || isMerging}
              onClick={() => void handleMerge()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Combine className="h-4 w-4" />
              {isMerging ? "Merging PDFs..." : `Merge ${entries.length} PDFs`}
            </button>
            {entries.length === 1 && (
              <p className="text-center text-xs text-amber-700 dark:text-amber-300">
                Add at least 1 more PDF file to merge.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-8">
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}
          {successMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              {successMessage}
            </div>
          )}

          {entries.length === 0 ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-studio-border bg-studio-surface p-8 text-center shadow-card">
              <FileText className="mb-3 h-10 w-10 text-studio-muted" />
              <p className="text-sm font-semibold text-studio-ink">No PDFs added yet</p>
              <p className="mt-1 max-w-sm text-xs text-studio-muted">
                Drop or select multiple PDF files to inspect page counts and arrange the merge order.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-card">
              <div className="flex items-center justify-between border-b border-studio-border px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-studio-muted">
                  Merge Sequence ({entries.length} files • {totalPages} pages)
                </span>
                <button
                  type="button"
                  onClick={() => setEntries([])}
                  className="text-xs font-semibold text-studio-muted hover:text-rose-600"
                >
                  Clear All
                </button>
              </div>
              <ul className="divide-y divide-studio-border">
                {entries.map((entry, idx) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-studio-bg/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 font-mono text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-studio-ink">
                          {entry.file.name}
                        </p>
                        <p className="font-mono text-xs text-studio-muted">
                          {entry.pageCount} {entry.pageCount === 1 ? "page" : "pages"} •{" "}
                          {formatBytes(entry.file.size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveEntry(idx, -1)}
                        aria-label={`Move ${entry.file.name} up`}
                        className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === entries.length - 1}
                        onClick={() => moveEntry(idx, 1)}
                        aria-label={`Move ${entry.file.name} down`}
                        className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeEntry(entry.id)}
                        aria-label={`Remove ${entry.file.name}`}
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
