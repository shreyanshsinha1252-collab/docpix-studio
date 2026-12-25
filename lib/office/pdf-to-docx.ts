import {
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";
import { extractStructuredPdfPages } from "./pdf-layout";

export type PdfToDocxMode = "editable" | "visual";

export interface PdfToDocxResult {
  blob: Blob;
  pageCount: number;
  scannedFallbackPages: number;
}

function mapDocxFont(familyHint: string): string {
  const f = familyHint.toLowerCase();
  if (f.includes("serif") && !f.includes("sans")) return "Georgia";
  if (f.includes("mono")) return "Courier New";
  return "Calibri";
}

async function dataUrlToUint8Array(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl);
  return new Uint8Array(await res.arrayBuffer());
}

export async function convertPdfToDocx(
  pdfBytes: Uint8Array,
  mode: PdfToDocxMode,
  onProgress?: (status: string) => void
): Promise<PdfToDocxResult> {
  const children: (Paragraph | Table)[] = [];
  let scannedFallbackPages = 0;

  if (mode === "visual") {
    const pdfDoc = await openPdfJsDocument(pdfBytes);
    try {
      const total = pdfDoc.numPages;
      for (let p = 1; p <= total; p += 1) {
        onProgress?.(`Rendering page ${p} of ${total} for Word layout...`);
        const rendered = await renderPdfPageToDataUrl(pdfDoc, p, {
          scale: 2.2,
          mimeType: "image/png",
          background: "#FFFFFF",
        });
        const imgBytes = await dataUrlToUint8Array(rendered.dataUrl);
        const maxWidthPx = 620;
        const scale = maxWidthPx / Math.max(1, rendered.width);
        const drawW = Math.round(rendered.width * scale);
        const drawH = Math.round(rendered.height * scale);

        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                type: "png",
                data: imgBytes,
                transformation: { width: drawW, height: drawH },
              }),
            ],
            spacing: { after: 120 },
          })
        );

        if (p < total) {
          children.push(new Paragraph({ children: [new PageBreak()] }));
        }
      }

      const doc = new Document({
        sections: [{ children }],
      });
      const blob = await Packer.toBlob(doc);
      return { blob, pageCount: total, scannedFallbackPages: 0 };
    } finally {
      await pdfDoc.destroy();
    }
  }

  // Editable mode: structured headings, styled text, and tables (with scanned-page image fallback)
  const pages = await extractStructuredPdfPages(pdfBytes, (p, total) => {
    onProgress?.(`Extracting layout from page ${p} of ${total}...`);
  });

  const needsRasterFallback = pages.some((p) => !p.hasText);
  const pdfDocForFallback = needsRasterFallback ? await openPdfJsDocument(pdfBytes) : null;

  try {
    for (let idx = 0; idx < pages.length; idx += 1) {
      const page = pages[idx];

      if (!page.hasText && pdfDocForFallback) {
        scannedFallbackPages += 1;
        onProgress?.(`Page ${page.pageNumber} has no text layer; embedding scanned page image...`);
        const rendered = await renderPdfPageToDataUrl(pdfDocForFallback, page.pageNumber, {
          scale: 2.0,
          mimeType: "image/png",
          background: "#FFFFFF",
        });
        const imgBytes = await dataUrlToUint8Array(rendered.dataUrl);
        const targetW = 600;
        const targetH = Math.round((rendered.height / Math.max(1, rendered.width)) * targetW);
        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                type: "png",
                data: imgBytes,
                transformation: { width: targetW, height: targetH },
              }),
            ],
          })
        );
      } else {
        for (const block of page.blocks) {
          if (block.kind === "paragraph") {
            const runs = block.lines.flatMap((line, lineIdx) => {
              const lineRuns = line.runs.map(
                (r) =>
                  new TextRun({
                    text: r.text,
                    bold: r.bold || block.headingLevel > 0,
                    italics: r.italic,
                    font: mapDocxFont(r.fontFamily),
                    size: Math.max(16, Math.min(64, Math.round(r.fontSizePt * 2))),
                  })
              );
              if (lineIdx < line.runs.length && lineIdx < block.lines.length - 1) {
                lineRuns.push(new TextRun({ text: " " }));
              }
              return lineRuns;
            });

            children.push(
              new Paragraph({
                heading:
                  block.headingLevel === 1
                    ? HeadingLevel.HEADING_1
                    : block.headingLevel === 2
                      ? HeadingLevel.HEADING_2
                      : undefined,
                children: runs.length > 0 ? runs : [new TextRun(block.text)],
                spacing: {
                  before: block.headingLevel > 0 ? 180 : 60,
                  after: block.headingLevel > 0 ? 100 : 120,
                },
              })
            );
          } else {
            const tableRows = block.rows.map((cells, rIdx) => {
              const isHeader = rIdx === 0;
              return new TableRow({
                children: cells.map(
                  (cellText) =>
                    new TableCell({
                      shading: isHeader
                        ? { type: ShadingType.SOLID, color: "F1F5F9", fill: "F1F5F9" }
                        : undefined,
                      borders: {
                        top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                        bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                        left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                        right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                      },
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: cellText || " ",
                              bold: isHeader,
                              size: 20,
                              font: "Calibri",
                            }),
                          ],
                        }),
                      ],
                    })
                ),
              });
            });

            children.push(
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: tableRows,
              })
            );
            children.push(new Paragraph({ text: "", spacing: { after: 100 } }));
          }
        }
      }

      if (idx < pages.length - 1) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }
  } finally {
    if (pdfDocForFallback) {
      await pdfDocForFallback.destroy();
    }
  }

  onProgress?.("Packaging .docx archive...");
  const doc = new Document({
    sections: [
      {
        properties: {},
        children:
          children.length > 0
            ? children
            : [new Paragraph("Empty PDF document")],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return {
    blob,
    pageCount: pages.length,
    scannedFallbackPages,
  };
}
