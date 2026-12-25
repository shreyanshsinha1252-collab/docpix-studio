"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode,
  FileSpreadsheet,
  FileText,
  Server,
} from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { downloadBlob, isBrowser, stripExtension } from "@/lib/browser-utils";

type ClientDocKind = "txt" | "md" | "csv";
type WorkerTargetFormat = "pdf" | "docx" | "pptx" | "xlsx";

const SAMPLE_CONTENT: Record<ClientDocKind, string> = {
  txt: `DocPix Studio — Local Note Export\n\nThis plain text document is converted to a formatted PDF directly inside your browser.\nNo file ever leaves your device.`,
  md: `# Project Brief\n\nDocPix Studio converts Markdown notes into clean PDFs completely client-side.\n\n## Key Benefits\n- Zero server uploads\n- Automatic page breaks\n- Clean headings, bullet lists, and code blocks\n\n> Privacy first: files stay in your browser.\n\n\`\`\`\nnpm run build\n\`\`\``,
  csv: `Tool,Suite,Execution,Status\nResize & Compress,Pi7 Image,100% Browser,Ready\nPassport Photo Maker,Pi7 Image,100% Browser,Ready\nMerge & Split PDF,iLovePDF,100% Browser,Ready\nOffice DOCX/PPTX/XLSX,LibreOffice Worker,Optional API URL,Configurable`,
};

function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.length > 0));
}

export function OfficeConverterTool() {
  const workerUrl = process.env.NEXT_PUBLIC_CONVERTER_API_URL?.trim() ?? "";
  const hasWorker = workerUrl.length > 0;

  const [docKind, setDocKind] = useState<ClientDocKind>("md");
  const [title, setTitle] = useState<string>("document");
  const [content, setContent] = useState<string>(SAMPLE_CONTENT.md);
  const [pageFormat, setPageFormat] = useState<"a4" | "letter">("a4");
  const [fontSize, setFontSize] = useState<number>(11);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Optional external worker state
  const [workerFile, setWorkerFile] = useState<File | null>(null);
  const [workerTarget, setWorkerTarget] = useState<WorkerTargetFormat>("pdf");
  const [isWorkerRunning, setIsWorkerRunning] = useState<boolean>(false);
  const [workerError, setWorkerError] = useState<string | null>(null);

  const csvRows = useMemo(() => (docKind === "csv" ? parseCsvRows(content) : []), [content, docKind]);

  const handleClientFileSelect = async (files: File[]) => {
    if (!isBrowser() || files.length === 0) return;
    const file = files[0];
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const text = await file.text();
    setTitle(stripExtension(file.name));
    setContent(text);
    setErrorMessage(null);

    if (ext === "csv") {
      setDocKind("csv");
    } else if (ext === "md" || ext === "markdown") {
      setDocKind("md");
    } else {
      setDocKind("txt");
    }
  };

  const handleExportClientPdf = async () => {
    if (!isBrowser() || !content.trim()) {
      setErrorMessage("Enter or upload TXT, Markdown, or CSV content first.");
      return;
    }

    setIsExporting(true);
    setErrorMessage(null);

    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({
        orientation: docKind === "csv" && (csvRows[0]?.length ?? 0) > 5 ? "landscape" : "portrait",
        unit: "mm",
        format: pageFormat,
      });

      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 15;
      const maxWidth = pageW - margin * 2;
      let cursorY = margin;

      const ensureSpace = (neededMm: number, onNewPage?: () => void) => {
        if (cursorY + neededMm > pageH - margin) {
          doc.addPage();
          cursorY = margin;
          if (onNewPage) onNewPage();
        }
      };

      if (docKind === "txt") {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(fontSize);
        doc.setTextColor(16, 24, 40);
        const lineHeight = fontSize * 0.45;
        const paragraphs = content.replace(/\r\n/g, "\n").split("\n");

        for (const para of paragraphs) {
          if (para.trim() === "") {
            cursorY += lineHeight * 0.8;
            ensureSpace(lineHeight);
            continue;
          }
          const wrapped = doc.splitTextToSize(para, maxWidth) as string[];
          for (const line of wrapped) {
            ensureSpace(lineHeight);
            doc.text(line, margin, cursorY);
            cursorY += lineHeight;
          }
        }
      } else if (docKind === "md") {
        const lines = content.replace(/\r\n/g, "\n").split("\n");
        let inCodeBlock = false;

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (line.startsWith("```")) {
            inCodeBlock = !inCodeBlock;
            cursorY += 2;
            continue;
          }

          if (inCodeBlock) {
            doc.setFont("courier", "normal");
            doc.setFontSize(Math.max(8.5, fontSize - 1.5));
            doc.setTextColor(30, 41, 59);
            const wrapped = doc.splitTextToSize(line || " ", maxWidth - 6) as string[];
            for (const wLine of wrapped) {
              ensureSpace(5);
              doc.setFillColor(241, 245, 249);
              doc.rect(margin, cursorY - 3.5, maxWidth, 5, "F");
              doc.text(wLine, margin + 3, cursorY);
              cursorY += 4.8;
            }
            continue;
          }

          if (line.startsWith("# ")) {
            ensureSpace(10);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(18);
            doc.setTextColor(15, 23, 42);
            const wrapped = doc.splitTextToSize(line.slice(2), maxWidth) as string[];
            for (const wLine of wrapped) {
              doc.text(wLine, margin, cursorY);
              cursorY += 7.5;
            }
            cursorY += 1.5;
          } else if (line.startsWith("## ")) {
            ensureSpace(8);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(14);
            doc.setTextColor(30, 41, 59);
            const wrapped = doc.splitTextToSize(line.slice(3), maxWidth) as string[];
            for (const wLine of wrapped) {
              doc.text(wLine, margin, cursorY);
              cursorY += 6;
            }
            cursorY += 1;
          } else if (line.startsWith("### ")) {
            ensureSpace(7);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(12);
            doc.setTextColor(51, 65, 85);
            const wrapped = doc.splitTextToSize(line.slice(4), maxWidth) as string[];
            for (const wLine of wrapped) {
              doc.text(wLine, margin, cursorY);
              cursorY += 5.5;
            }
          } else if (/^[-*]\s+/.test(line)) {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(fontSize);
            doc.setTextColor(16, 24, 40);
            const body = line.replace(/^[-*]\s+/, "");
            const wrapped = doc.splitTextToSize(body, maxWidth - 6) as string[];
            wrapped.forEach((wLine, idx) => {
              ensureSpace(5.5);
              if (idx === 0) doc.text("•", margin + 1.5, cursorY);
              doc.text(wLine, margin + 6, cursorY);
              cursorY += fontSize * 0.45;
            });
          } else if (line.startsWith("> ")) {
            doc.setFont("helvetica", "italic");
            doc.setFontSize(fontSize);
            doc.setTextColor(71, 85, 105);
            const wrapped = doc.splitTextToSize(line.slice(2), maxWidth - 6) as string[];
            for (const wLine of wrapped) {
              ensureSpace(5.5);
              doc.setDrawColor(99, 102, 241);
              doc.setLineWidth(0.8);
              doc.line(margin + 1, cursorY - 3.5, margin + 1, cursorY + 1.2);
              doc.text(wLine, margin + 5, cursorY);
              cursorY += fontSize * 0.45;
            }
          } else if (line.trim() === "---") {
            ensureSpace(5);
            doc.setDrawColor(203, 213, 225);
            doc.setLineWidth(0.3);
            doc.line(margin, cursorY, pageW - margin, cursorY);
            cursorY += 4;
          } else if (line.trim() === "") {
            cursorY += 3.2;
          } else {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(fontSize);
            doc.setTextColor(16, 24, 40);
            const wrapped = doc.splitTextToSize(line, maxWidth) as string[];
            for (const wLine of wrapped) {
              ensureSpace(5.5);
              doc.text(wLine, margin, cursorY);
              cursorY += fontSize * 0.45;
            }
          }
        }
      } else {
        // CSV table rendering
        if (csvRows.length === 0) {
          throw new Error("No CSV rows found.");
        }
        const colCount = Math.max(...csvRows.map((r) => r.length));
        const colW = maxWidth / Math.max(1, colCount);
        const cellFontSize = Math.min(10, fontSize);
        const lineH = 4.2;

        const drawCsvRow = (row: string[], isHeader: boolean) => {
          doc.setFont("helvetica", isHeader ? "bold" : "normal");
          doc.setFontSize(cellFontSize);
          const wrappedCells = Array.from({ length: colCount }, (_, cIdx) =>
            doc.splitTextToSize(row[cIdx] ?? "", Math.max(8, colW - 3)) as string[]
          );
          const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length));
          const rowH = maxLines * lineH + 3;

          ensureSpace(rowH, () => {
            if (!isHeader && csvRows[0]) {
              drawCsvRow(csvRows[0], true);
            }
          });

          for (let c = 0; c < colCount; c += 1) {
            const x = margin + c * colW;
            if (isHeader) {
              doc.setFillColor(241, 245, 249);
              doc.rect(x, cursorY, colW, rowH, "FD");
              doc.setTextColor(15, 23, 42);
            } else {
              doc.setDrawColor(226, 232, 240);
              doc.rect(x, cursorY, colW, rowH, "S");
              doc.setTextColor(30, 41, 59);
            }

            const linesInCell = wrappedCells[c];
            linesInCell.forEach((cellLine, lineIdx) => {
              doc.text(cellLine, x + 1.5, cursorY + 4 + lineIdx * lineH);
            });
          }

          cursorY += rowH;
        };

        csvRows.forEach((row, idx) => drawCsvRow(row, idx === 0));
      }

      doc.save(`${title.trim() || "document"}.pdf`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to generate PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleWorkerConvert = async () => {
    if (!hasWorker || !workerFile) return;
    setIsWorkerRunning(true);
    setWorkerError(null);

    try {
      const formData = new FormData();
      formData.append("file", workerFile);
      formData.append("target_format", workerTarget);

      const endpoint = `${workerUrl.replace(/\/$/, "")}/convert`;
      const response = await fetch(endpoint, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const msg = await response.text();
        throw new Error(msg || `Worker responded with HTTP ${response.status}`);
      }
      const blob = await response.blob();
      downloadBlob(blob, `${stripExtension(workerFile.name)}.${workerTarget}`);
    } catch (err) {
      setWorkerError(
        err instanceof Error ? err.message : "Could not reach external converter worker."
      );
    } finally {
      setIsWorkerRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Section 1: 100% Client-Side TXT / MD / CSV -> PDF */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-5">
          <div className="flex items-center justify-between border-b border-studio-border pb-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                100% Browser-Side
              </span>
              <h2 className="mt-1.5 text-base font-bold text-studio-ink">
                TXT / Markdown / CSV to PDF
              </h2>
            </div>
          </div>

          <FileDropzone
            accept=".txt,.md,.markdown,.csv,text/plain,text/markdown,text/csv"
            compact
            onFilesSelected={(files) => void handleClientFileSelect(files)}
            title="Drop .txt, .md, or .csv file"
            subtitle="Or type/paste content directly in the editor."
          />

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-studio-ink">Format Mode</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "txt" as ClientDocKind, label: "Plain TXT", icon: FileText },
                { id: "md" as ClientDocKind, label: "Markdown", icon: FileCode },
                { id: "csv" as ClientDocKind, label: "CSV Table", icon: FileSpreadsheet },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setDocKind(item.id);
                      if (
                        Object.values(SAMPLE_CONTENT).includes(content) ||
                        content.trim() === ""
                      ) {
                        setContent(SAMPLE_CONTENT[item.id]);
                      }
                    }}
                    className={[
                      "flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition",
                      docKind === item.id
                        ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200"
                        : "border-studio-border bg-studio-surface text-studio-muted",
                    ].join(" ")}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="office-pdf-title" className="mb-1 block text-xs font-semibold text-studio-ink">
                Output Filename
              </label>
              <input
                id="office-pdf-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink"
              />
            </div>

            <div>
              <label htmlFor="office-page-size" className="mb-1 block text-xs font-semibold text-studio-ink">
                Page Format
              </label>
              <select
                id="office-page-size"
                value={pageFormat}
                onChange={(e) => setPageFormat(e.target.value as "a4" | "letter")}
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink"
              >
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-semibold text-studio-ink">Base Font Size</span>
              <span className="font-mono">{fontSize} pt</span>
            </div>
            <input
              type="range"
              min={8}
              max={16}
              step={0.5}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>

          <button
            type="button"
            disabled={isExporting || !content.trim()}
            onClick={() => void handleExportClientPdf()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {isExporting ? "Generating PDF..." : `Export ${docKind.toUpperCase()} as PDF`}
          </button>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="client-doc-editor" className="text-xs font-bold uppercase tracking-wider text-studio-muted">
              {docKind.toUpperCase()} Content Editor
            </label>
            <span className="font-mono text-xs text-studio-muted">
              {docKind === "csv"
                ? `${csvRows.length} rows × ${csvRows[0]?.length ?? 0} cols`
                : `${content.split("\n").length} lines`}
            </span>
          </div>
          <textarea
            id="client-doc-editor"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={15}
            className="w-full flex-1 rounded-xl border border-studio-border bg-studio-bg p-3.5 font-mono text-xs leading-relaxed text-studio-ink focus:border-blue-500 focus:bg-studio-surface focus:outline-none"
          />
        </div>
      </section>

      {/* Section 2: Optional External LibreOffice Worker Card */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-studio-elevated text-studio-ink">
                <Server className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold text-studio-ink">
                Full DOCX / PPTX / XLSX &amp; PDF-to-Office Conversion
              </h2>
              {hasWorker ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Worker Configured
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300">
                  Optional External Worker Needed
                </span>
              )}
            </div>
            <p className="max-w-3xl text-sm text-studio-muted">
              Modern <code className="font-mono text-xs">.docx</code>,{" "}
              <code className="font-mono text-xs">.pptx</code>, and{" "}
              <code className="font-mono text-xs">.pdf</code> conversions already work directly in
              your browser via our dedicated Word &amp; PowerPoint tools. Legacy{" "}
              <code className="font-mono text-xs">.doc</code> /{" "}
              <code className="font-mono text-xs">.ppt</code> /{" "}
              <code className="font-mono text-xs">.xlsx</code> or full LibreOffice fidelity can
              connect to an optional external worker via{" "}
              <code className="rounded bg-studio-elevated px-1.5 py-0.5 font-mono text-xs text-studio-ink">
                NEXT_PUBLIC_CONVERTER_API_URL
              </code>
              .
            </p>
          </div>
        </div>

        {hasWorker ? (
          <div className="mt-5 grid gap-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-800/70 dark:bg-emerald-950/30 sm:grid-cols-12 sm:items-center">
            <div className="sm:col-span-6">
              <FileDropzone
                accept=".docx,.pptx,.xlsx,.odt,.ods,.odp,.pdf"
                compact
                onFilesSelected={(files) => setWorkerFile(files[0] ?? null)}
                title={workerFile ? workerFile.name : "Select DOCX, PPTX, XLSX, or PDF"}
                subtitle={`Sends to ${workerUrl}/convert`}
              />
            </div>
            <div className="space-y-3 sm:col-span-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-studio-ink">
                  Target Output Format
                </label>
                <select
                  value={workerTarget}
                  onChange={(e) => setWorkerTarget(e.target.value as WorkerTargetFormat)}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-bold text-studio-ink"
                >
                  <option value="pdf">PDF (from DOCX / PPTX / XLSX)</option>
                  <option value="docx">DOCX (from PDF)</option>
                  <option value="pptx">PPTX (from PDF)</option>
                  <option value="xlsx">XLSX (from PDF)</option>
                </select>
              </div>
              <button
                type="button"
                disabled={!workerFile || isWorkerRunning}
                onClick={() => void handleWorkerConvert()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-studio-ink px-4 py-2.5 text-xs font-bold text-studio-bg hover:opacity-90 disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {isWorkerRunning ? "Converting via Worker..." : "Convert via External Worker"}
              </button>
              {workerError && <p className="text-xs font-medium text-rose-700 dark:text-rose-300">{workerError}</p>}
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-studio-border bg-studio-bg p-4 text-xs text-studio-muted">
            <p className="font-semibold text-studio-ink">How to enable Office conversion later:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>
                Host a lightweight LibreOffice container (e.g., Cloud Run, Railway, Fly.io, or your
                own VPS) exposing <code className="font-mono">POST /convert</code> accepting
                multipart <code className="font-mono">file</code> and{" "}
                <code className="font-mono">target_format</code>.
              </li>
              <li>
                In Vercel Project Settings → Environment Variables (or local{" "}
                <code className="font-mono">.env.local</code>), set{" "}
                <code className="font-mono">
                  NEXT_PUBLIC_CONVERTER_API_URL=https://your-worker-url
                </code>{" "}
                and redeploy.
              </li>
              <li>
                Vercel builds cleanly with zero Python/LibreOffice dependencies inside this repo.
              </li>
            </ol>
          </div>
        )}
      </section>
    </div>
  );
}
