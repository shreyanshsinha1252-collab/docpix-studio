import { openPdfJsDocument } from "@/lib/pdf-client";

export interface PdfStyledRun {
  text: string;
  xPt: number;
  widthPt: number;
  fontSizePt: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
}

export interface PdfTextLine {
  yPt: number;
  xPt: number;
  widthPt: number;
  fontSizePt: number;
  runs: PdfStyledRun[];
  text: string;
}

export interface PdfParagraphBlock {
  kind: "paragraph";
  headingLevel: 0 | 1 | 2;
  xPt: number;
  yPt: number;
  widthPt: number;
  fontSizePt: number;
  lines: PdfTextLine[];
  text: string;
}

export interface PdfTableBlock {
  kind: "table";
  xPt: number;
  yPt: number;
  widthPt: number;
  columnStartsPt: number[];
  rows: string[][];
}

export type PdfContentBlock = PdfParagraphBlock | PdfTableBlock;

export interface ExtractedPdfPage {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  hasText: boolean;
  rawText: string;
  blocks: PdfContentBlock[];
}

interface RawSpan {
  text: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  fontSizePt: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
}

function splitLineIntoSegments(spans: RawSpan[]): { xPt: number; widthPt: number; text: string; runs: PdfStyledRun[] }[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => a.xPt - b.xPt);
  const segments: { xPt: number; endPt: number; spans: RawSpan[] }[] = [];

  for (const span of sorted) {
    const prev = segments[segments.length - 1];
    const gapThreshold = Math.max(16, span.fontSizePt * 1.45);
    if (!prev || span.xPt - prev.endPt > gapThreshold) {
      segments.push({
        xPt: span.xPt,
        endPt: span.xPt + span.widthPt,
        spans: [span],
      });
    } else {
      prev.spans.push(span);
      prev.endPt = Math.max(prev.endPt, span.xPt + span.widthPt);
    }
  }

  return segments.map((seg) => {
    const runs: PdfStyledRun[] = seg.spans.map((s) => ({
      text: s.text,
      xPt: s.xPt,
      widthPt: s.widthPt,
      fontSizePt: s.fontSizePt,
      fontFamily: s.fontFamily,
      bold: s.bold,
      italic: s.italic,
    }));
    const joined = seg.spans
      .map((s, idx) => {
        if (idx === 0) return s.text;
        const prevSpan = seg.spans[idx - 1];
        const gap = s.xPt - (prevSpan.xPt + prevSpan.widthPt);
        const needsSpace =
          gap > Math.max(1.5, s.fontSizePt * 0.16) &&
          !prevSpan.text.endsWith(" ") &&
          !s.text.startsWith(" ");
        return (needsSpace ? " " : "") + s.text;
      })
      .join("")
      .trim();

    return {
      xPt: seg.xPt,
      widthPt: Math.max(10, seg.endPt - seg.xPt),
      text: joined,
      runs,
    };
  });
}

function alignSegmentsToColumns(
  segments: { xPt: number; text: string }[],
  colAnchors: number[]
): string[] {
  const row = Array.from({ length: colAnchors.length }, () => "");
  for (const seg of segments) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let c = 0; c < colAnchors.length; c += 1) {
      const dist = Math.abs(seg.xPt - colAnchors[c]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = c;
      }
    }
    row[bestIdx] = row[bestIdx] ? `${row[bestIdx]} ${seg.text}` : seg.text;
  }
  return row;
}

export async function extractStructuredPdfPages(
  pdfBytes: Uint8Array,
  onProgress?: (page: number, total: number) => void
): Promise<ExtractedPdfPage[]> {
  const pdfDoc = await openPdfJsDocument(pdfBytes);
  const pages: ExtractedPdfPage[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      if (onProgress) onProgress(pageNum, pdfDoc.numPages);
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const rawSpans: RawSpan[] = [];
      for (const item of textContent.items) {
        if (!("str" in item) || !item.str || !item.str.trim()) continue;
        const transform = item.transform;
        const fontSizePt = Math.max(
          6,
          Math.round(Math.hypot(transform[0], transform[1]) || item.height || 11)
        );
        const xPt = transform[4];
        const yPt = viewport.height - transform[5];
        const styleInfo = textContent.styles[item.fontName];
        const family = styleInfo?.fontFamily ?? "sans-serif";
        const fontHint = `${item.fontName} ${family}`;

        rawSpans.push({
          text: item.str,
          xPt,
          yPt,
          widthPt: Math.max(2, item.width || item.str.length * fontSizePt * 0.5),
          fontSizePt,
          fontFamily: family,
          bold: /bold|black|heavy|semibold|demi/i.test(fontHint),
          italic: /italic|oblique/i.test(fontHint),
        });
      }

      if (rawSpans.length === 0) {
        pages.push({
          pageNumber: pageNum,
          widthPt: viewport.width,
          heightPt: viewport.height,
          hasText: false,
          rawText: "",
          blocks: [],
        });
        continue;
      }

      // Compute median font size for heading detection
      const sortedSizes = rawSpans.map((s) => s.fontSizePt).sort((a, b) => a - b);
      const medianSize = sortedSizes[Math.floor(sortedSizes.length / 2)] || 11;

      // Cluster into horizontal lines by Y
      const sortedByY = [...rawSpans].sort((a, b) => a.yPt - b.yPt || a.xPt - b.xPt);
      const clusteredRows: { yPt: number; spans: RawSpan[] }[] = [];

      for (const span of sortedByY) {
        const prev = clusteredRows[clusteredRows.length - 1];
        const tol = Math.max(3, span.fontSizePt * 0.45);
        if (!prev || Math.abs(span.yPt - prev.yPt) > tol) {
          clusteredRows.push({ yPt: span.yPt, spans: [span] });
        } else {
          prev.spans.push(span);
        }
      }

      const segmentedRows = clusteredRows.map((row) => {
        const segments = splitLineIntoSegments(row.spans);
        const avgSize =
          row.spans.reduce((acc, s) => acc + s.fontSizePt, 0) / Math.max(1, row.spans.length);
        return {
          yPt: row.yPt,
          fontSizePt: avgSize,
          segments,
        };
      });

      // Group rows into Tables vs Paragraphs
      const blocks: PdfContentBlock[] = [];
      let i = 0;
      while (i < segmentedRows.length) {
        const current = segmentedRows[i];

        // Detect multi-row aligned tables (>= 2 consecutive rows with >= 2 horizontally separated segments)
        if (current.segments.length >= 2) {
          let j = i + 1;
          while (
            j < segmentedRows.length &&
            segmentedRows[j].segments.length >= 2 &&
            segmentedRows[j].yPt - segmentedRows[j - 1].yPt < current.fontSizePt * 3.5
          ) {
            j += 1;
          }

          if (j - i >= 2) {
            // Find canonical column anchors from max-segment row
            const tableRowsSlice = segmentedRows.slice(i, j);
            const anchorRow = tableRowsSlice.reduce((best, r) =>
              r.segments.length > best.segments.length ? r : best
            );
            const colAnchors = anchorRow.segments.map((s) => s.xPt);
            const alignedRows = tableRowsSlice.map((r) =>
              alignSegmentsToColumns(r.segments, colAnchors)
            );
            const minX = Math.min(...tableRowsSlice.map((r) => r.segments[0].xPt));
            const maxEnd = Math.max(
              ...tableRowsSlice.map((r) => {
                const last = r.segments[r.segments.length - 1];
                return last.xPt + last.widthPt;
              })
            );

            blocks.push({
              kind: "table",
              xPt: minX,
              yPt: current.yPt,
              widthPt: Math.max(60, maxEnd - minX),
              columnStartsPt: colAnchors,
              rows: alignedRows,
            });
            i = j;
            continue;
          }
        }

        // Otherwise build a Paragraph block (merging closely spaced non-heading lines)
        const paraLines: PdfTextLine[] = [];
        const startX = current.segments[0]?.xPt ?? 40;
        const startSize = current.fontSizePt;
        const headingLevel: 0 | 1 | 2 =
          startSize >= medianSize * 1.45 ? 1 : startSize >= medianSize * 1.18 ? 2 : 0;

        let k = i;
        while (k < segmentedRows.length) {
          const row = segmentedRows[k];
          if (k > i) {
            if (row.segments.length >= 2 && k + 1 < segmentedRows.length && segmentedRows[k + 1].segments.length >= 2) {
              break;
            }
            const gapY = row.yPt - segmentedRows[k - 1].yPt;
            const sizeDiff = Math.abs(row.fontSizePt - startSize);
            if (gapY > startSize * 1.85 || sizeDiff > 2.5 || headingLevel > 0) {
              break;
            }
          }
          const combinedRuns = row.segments.flatMap((seg, segIdx) =>
            segIdx === 0
              ? seg.runs
              : [{ text: "   ", xPt: seg.xPt, widthPt: 8, fontSizePt: row.fontSizePt, fontFamily: "sans-serif", bold: false, italic: false }, ...seg.runs]
          );
          const lineText = row.segments.map((s) => s.text).join("   ").trim();
          const lineStartX = row.segments[0]?.xPt ?? startX;
          const lastSeg = row.segments[row.segments.length - 1];
          const lineEndX = lastSeg ? lastSeg.xPt + lastSeg.widthPt : lineStartX + 100;

          paraLines.push({
            yPt: row.yPt,
            xPt: lineStartX,
            widthPt: Math.max(20, lineEndX - lineStartX),
            fontSizePt: row.fontSizePt,
            runs: combinedRuns,
            text: lineText,
          });
          k += 1;
        }

        const blockText = paraLines.map((l) => l.text).join(" ").trim();
        if (blockText) {
          blocks.push({
            kind: "paragraph",
            headingLevel,
            xPt: startX,
            yPt: current.yPt,
            widthPt: Math.max(...paraLines.map((l) => l.widthPt)),
            fontSizePt: startSize,
            lines: paraLines,
            text: blockText,
          });
        }
        i = Math.max(i + 1, k);
      }

      const rawText = blocks
        .map((b) =>
          b.kind === "paragraph"
            ? b.text
            : b.rows.map((r) => r.join(" | ")).join("\n")
        )
        .join("\n\n");

      pages.push({
        pageNumber: pageNum,
        widthPt: viewport.width,
        heightPt: viewport.height,
        hasText: true,
        rawText,
        blocks,
      });
    }
  } finally {
    await pdfDoc.destroy();
  }

  return pages;
}
