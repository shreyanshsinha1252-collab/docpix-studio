import { openPdfJsDocument, renderPdfPageToDataUrl } from "@/lib/pdf-client";
import { extractStructuredPdfPages } from "./pdf-layout";

export type PdfToPptxMode = "editable" | "visual";

export interface PdfToPptxResult {
  blob: Blob;
  slideCount: number;
  scannedFallbackSlides: number;
}

function mapPptxFont(familyHint: string): string {
  const f = familyHint.toLowerCase();
  if (f.includes("serif") && !f.includes("sans")) return "Georgia";
  if (f.includes("mono")) return "Courier New";
  return "Arial";
}

export async function convertPdfToPptx(
  pdfBytes: Uint8Array,
  mode: PdfToPptxMode,
  onProgress?: (status: string) => void
): Promise<PdfToPptxResult> {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const pres = new PptxGenJS();

  if (mode === "visual") {
    const pdfDoc = await openPdfJsDocument(pdfBytes);
    try {
      const total = pdfDoc.numPages;
      const firstPage = await pdfDoc.getPage(1);
      const firstVp = firstPage.getViewport({ scale: 1 });
      const slideWIn = Math.max(4, Math.min(20, firstVp.width / 72));
      const slideHIn = Math.max(3, Math.min(20, firstVp.height / 72));
      pres.defineLayout({ name: "PDF_VISUAL", width: slideWIn, height: slideHIn });
      pres.layout = "PDF_VISUAL";

      const extracted = await extractStructuredPdfPages(pdfBytes);

      for (let p = 1; p <= total; p += 1) {
        onProgress?.(`Rendering slide ${p} of ${total}...`);
        const rendered = await renderPdfPageToDataUrl(pdfDoc, p, {
          scale: 2.2,
          mimeType: "image/png",
          background: "#FFFFFF",
        });

        const slide = pres.addSlide();
        slide.background = { color: "FFFFFF" };

        const pageAspect = rendered.width / Math.max(1, rendered.height);
        const slideAspect = slideWIn / slideHIn;
        let drawW = slideWIn;
        let drawH = slideHIn;
        let offsetX = 0;
        let offsetY = 0;
        if (pageAspect > slideAspect) {
          drawH = slideWIn / pageAspect;
          offsetY = (slideHIn - drawH) / 2;
        } else {
          drawW = slideHIn * pageAspect;
          offsetX = (slideWIn - drawW) / 2;
        }

        slide.addImage({
          data: rendered.dataUrl,
          x: offsetX,
          y: offsetY,
          w: drawW,
          h: drawH,
        });

        const notes = extracted[p - 1]?.rawText;
        if (notes) {
          slide.addNotes(notes);
        }
      }

      onProgress?.("Packaging .pptx presentation...");
      const output = await pres.write({ outputType: "blob" });
      return {
        blob: output as Blob,
        slideCount: total,
        scannedFallbackSlides: 0,
      };
    } finally {
      await pdfDoc.destroy();
    }
  }

  // Editable slides mode
  const pages = await extractStructuredPdfPages(pdfBytes, (p, total) => {
    onProgress?.(`Extracting slide layout ${p} of ${total}...`);
  });

  const firstPage = pages[0];
  const baseWIn = firstPage ? Math.max(4, Math.min(20, firstPage.widthPt / 72)) : 13.333;
  const baseHIn = firstPage ? Math.max(3, Math.min(20, firstPage.heightPt / 72)) : 7.5;
  pres.defineLayout({ name: "PDF_EDITABLE", width: baseWIn, height: baseHIn });
  pres.layout = "PDF_EDITABLE";

  const needsRaster = pages.some((p) => !p.hasText);
  const pdfDocForFallback = needsRaster ? await openPdfJsDocument(pdfBytes) : null;
  let scannedFallbackSlides = 0;

  try {
    for (const page of pages) {
      const slide = pres.addSlide();
      slide.background = { color: "FFFFFF" };

      if (!page.hasText && pdfDocForFallback) {
        scannedFallbackSlides += 1;
        const rendered = await renderPdfPageToDataUrl(pdfDocForFallback, page.pageNumber, {
          scale: 2.0,
          mimeType: "image/png",
          background: "#FFFFFF",
        });
        slide.addImage({
          data: rendered.dataUrl,
          x: 0,
          y: 0,
          w: baseWIn,
          h: baseHIn,
        });
        continue;
      }

      const scaleX = baseWIn / Math.max(1, page.widthPt);
      const scaleY = baseHIn / Math.max(1, page.heightPt);

      for (const block of page.blocks) {
        if (block.kind === "paragraph") {
          const xIn = Math.max(0.2, Math.min(baseWIn - 1, block.xPt * scaleX));
          const yIn = Math.max(0.15, Math.min(baseHIn - 0.4, (block.yPt - block.fontSizePt) * scaleY));
          const wIn = Math.max(1.5, Math.min(baseWIn - xIn - 0.2, block.widthPt * scaleX + 0.45));
          const lineHeightIn = Math.max(0.24, (block.fontSizePt * 1.45) / 72);
          const hIn = Math.max(0.32, Math.min(baseHIn - yIn, block.lines.length * lineHeightIn + 0.14));

          const firstRun = block.lines[0]?.runs[0];
          slide.addText(block.text, {
            x: xIn,
            y: yIn,
            w: wIn,
            h: hIn,
            fontFace: mapPptxFont(firstRun?.fontFamily ?? "sans-serif"),
            fontSize: Math.max(8, Math.min(54, Math.round(block.fontSizePt))),
            bold: Boolean(firstRun?.bold || block.headingLevel > 0),
            italic: Boolean(firstRun?.italic),
            color: "111827",
            valign: "top",
            margin: 2,
          });
        } else {
          const xIn = Math.max(0.2, Math.min(baseWIn - 2, block.xPt * scaleX));
          const yIn = Math.max(0.2, Math.min(baseHIn - 1, (block.yPt - 12) * scaleY));
          const wIn = Math.max(2.5, Math.min(baseWIn - xIn - 0.2, block.widthPt * scaleX + 0.5));

          const pptxRows = block.rows.map((cells, rIdx) =>
            cells.map((cell) => ({
              text: cell || " ",
              options: {
                bold: rIdx === 0,
                fontSize: 10,
                fontFace: "Arial",
                color: "111827",
                fill: rIdx === 0 ? { color: "F1F5F9" } : { color: "FFFFFF" },
                border: { type: "solid" as const, pt: 0.75, color: "CBD5E1" },
              },
            }))
          );

          slide.addTable(pptxRows, {
            x: xIn,
            y: yIn,
            w: wIn,
            fontSize: 10,
            margin: 4,
          });
        }
      }
    }
  } finally {
    if (pdfDocForFallback) {
      await pdfDocForFallback.destroy();
    }
  }

  onProgress?.("Packaging .pptx presentation...");
  const output = await pres.write({ outputType: "blob" });
  return {
    blob: output as Blob,
    slideCount: pages.length,
    scannedFallbackSlides,
  };
}
