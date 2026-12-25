import JSZip from "jszip";
import {
  buildRelsMap,
  bytesToPngOrJpegDataUrl,
  childElements,
  descendants,
  firstChild,
  getAttr,
  hexToRgb255,
  localTagName,
  mapOfficeFontToJsPdf,
  normalizeHexColor,
  parseXml,
} from "./ooxml-utils";

export interface DocxTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSizePt: number;
  fontFamily: string;
  colorHex: string;
}

export interface DocxImageItem {
  dataUrl: string;
  format: "PNG" | "JPEG";
  widthPt: number;
  heightPt: number;
}

export interface DocxParagraphBlock {
  kind: "paragraph";
  headingLevel: 0 | 1 | 2 | 3;
  align: "left" | "center" | "right" | "justify";
  bulletPrefix: string | null;
  spaceBeforePt: number;
  spaceAfterPt: number;
  runs: DocxTextRun[];
  images: DocxImageItem[];
}

export interface DocxTableCellData {
  fillHex: string | null;
  paragraphs: DocxParagraphBlock[];
}

export interface DocxTableBlock {
  kind: "table";
  colWidthsPct: number[];
  rows: DocxTableCellData[][];
}

export type DocxBlock = DocxParagraphBlock | DocxTableBlock;

export interface DocxConversionResult {
  pdfBytes: Uint8Array;
  blocks: DocxBlock[];
  pageWidthMm: number;
  pageHeightMm: number;
  tableCount: number;
  imageCount: number;
}

interface StyleRule {
  name: string;
  fontSizePt?: number;
  bold?: boolean;
  italic?: boolean;
  colorHex?: string;
  fontFamily?: string;
  headingLevel?: 0 | 1 | 2 | 3;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
}

function twipsToPt(val: string | null, fallbackPt: number): number {
  if (!val) return fallbackPt;
  const num = Number.parseInt(val, 10);
  if (Number.isNaN(num)) return fallbackPt;
  return num / 20;
}

function twipsToMm(val: string | null, fallbackMm: number): number {
  if (!val) return fallbackMm;
  const num = Number.parseInt(val, 10);
  if (Number.isNaN(num)) return fallbackMm;
  return (num / 1440) * 25.4;
}

function parseStylesMap(stylesXmlText: string | undefined): Map<string, StyleRule> {
  const map = new Map<string, StyleRule>();
  if (!stylesXmlText) return map;
  const doc = parseXml(stylesXmlText);
  const styleNodes = descendants(doc, "style");

  for (const sNode of styleNodes) {
    const styleId = getAttr(sNode, "styleId");
    if (!styleId) continue;
    const nameEl = firstChild(sNode, "name");
    const styleName = getAttr(nameEl, "val") || styleId;

    let headingLevel: 0 | 1 | 2 | 3 = 0;
    const lowerName = `${styleId} ${styleName}`.toLowerCase();
    if (lowerName.includes("title") || lowerName.includes("heading1") || lowerName.includes("heading 1")) {
      headingLevel = 1;
    } else if (lowerName.includes("heading2") || lowerName.includes("heading 2")) {
      headingLevel = 2;
    } else if (lowerName.includes("heading3") || lowerName.includes("heading 3")) {
      headingLevel = 3;
    }

    const rPr = firstChild(sNode, "rPr");
    const pPr = firstChild(sNode, "pPr");
    const szEl = rPr ? firstChild(rPr, "sz") : null;
    const szVal = getAttr(szEl, "val");
    const colorEl = rPr ? firstChild(rPr, "color") : null;
    const colorVal = getAttr(colorEl, "val");
    const rFontsEl = rPr ? firstChild(rPr, "rFonts") : null;
    const spacingEl = pPr ? firstChild(pPr, "spacing") : null;

    map.set(styleId, {
      name: styleName,
      headingLevel,
      fontSizePt: szVal ? Number.parseInt(szVal, 10) / 2 : headingLevel === 1 ? 20 : headingLevel === 2 ? 15 : headingLevel === 3 ? 12.5 : undefined,
      bold: rPr ? firstChild(rPr, "b") !== null || headingLevel > 0 : headingLevel > 0,
      italic: rPr ? firstChild(rPr, "i") !== null : false,
      colorHex: colorVal && colorVal !== "auto" ? normalizeHexColor(colorVal) : undefined,
      fontFamily: getAttr(rFontsEl, "ascii") || getAttr(rFontsEl, "hAnsi") || undefined,
      spaceBeforePt: spacingEl ? twipsToPt(getAttr(spacingEl, "before"), 0) : undefined,
      spaceAfterPt: spacingEl ? twipsToPt(getAttr(spacingEl, "after"), 6) : undefined,
    });
  }

  return map;
}

function parseNumberingFormats(numberingXmlText: string | undefined): Map<string, "bullet" | "decimal"> {
  const numMap = new Map<string, "bullet" | "decimal">();
  if (!numberingXmlText) return numMap;
  const doc = parseXml(numberingXmlText);

  const abstractFmt = new Map<string, "bullet" | "decimal">();
  for (const abs of descendants(doc, "abstractNum")) {
    const absId = getAttr(abs, "abstractNumId");
    if (!absId) continue;
    const lvl = firstChild(abs, "lvl");
    const numFmtEl = lvl ? firstChild(lvl, "numFmt") : null;
    const val = getAttr(numFmtEl, "val");
    abstractFmt.set(absId, val === "bullet" ? "bullet" : "decimal");
  }

  for (const num of descendants(doc, "num")) {
    const numId = getAttr(num, "numId");
    const absRef = firstChild(num, "abstractNumId");
    const absId = getAttr(absRef, "val");
    if (numId && absId) {
      numMap.set(numId, abstractFmt.get(absId) ?? "bullet");
    }
  }
  return numMap;
}

async function parseParagraphElement(
  pEl: Element,
  stylesMap: Map<string, StyleRule>,
  numFormats: Map<string, "bullet" | "decimal">,
  relsMap: Map<string, string>,
  zip: JSZip,
  listCounters: Map<string, number>,
  mediaCache: Map<string, { dataUrl: string; format: "PNG" | "JPEG" } | null>
): Promise<DocxParagraphBlock> {
  const pPr = firstChild(pEl, "pPr");
  const pStyleEl = pPr ? firstChild(pPr, "pStyle") : null;
  const styleId = getAttr(pStyleEl, "val");
  const styleRule = styleId ? stylesMap.get(styleId) : undefined;

  const jcEl = pPr ? firstChild(pPr, "jc") : null;
  const jcVal = getAttr(jcEl, "val");
  const align: DocxParagraphBlock["align"] =
    jcVal === "center"
      ? "center"
      : jcVal === "right" || jcVal === "end"
        ? "right"
        : jcVal === "both" || jcVal === "distribute"
          ? "justify"
          : "left";

  const spacingEl = pPr ? firstChild(pPr, "spacing") : null;
  const spaceBeforePt = spacingEl
    ? twipsToPt(getAttr(spacingEl, "before"), styleRule?.spaceBeforePt ?? 2)
    : styleRule?.spaceBeforePt ?? 2;
  const spaceAfterPt = spacingEl
    ? twipsToPt(getAttr(spacingEl, "after"), styleRule?.spaceAfterPt ?? 6)
    : styleRule?.spaceAfterPt ?? 6;

  // List bullet/number prefix
  let bulletPrefix: string | null = null;
  const numPr = pPr ? firstChild(pPr, "numPr") : null;
  if (numPr) {
    const numIdEl = firstChild(numPr, "numId");
    const numId = getAttr(numIdEl, "val") || "1";
    const fmt = numFormats.get(numId) ?? "bullet";
    if (fmt === "bullet") {
      bulletPrefix = "•";
    } else {
      const nextIdx = (listCounters.get(numId) ?? 0) + 1;
      listCounters.set(numId, nextIdx);
      bulletPrefix = `${nextIdx}.`;
    }
  }

  const runs: DocxTextRun[] = [];
  const images: DocxImageItem[] = [];

  const processRunNode = async (node: Element) => {
    const rPr = firstChild(node, "rPr");
    const szEl = rPr ? firstChild(rPr, "sz") : null;
    const szVal = getAttr(szEl, "val");
    const fontSizePt = szVal
      ? Number.parseInt(szVal, 10) / 2
      : styleRule?.fontSizePt ?? 11;

    const boldEl = rPr ? firstChild(rPr, "b") : null;
    const boldVal = getAttr(boldEl, "val");
    const bold = boldEl ? boldVal !== "0" && boldVal !== "false" : Boolean(styleRule?.bold);

    const italicEl = rPr ? firstChild(rPr, "i") : null;
    const italicVal = getAttr(italicEl, "val");
    const italic = italicEl ? italicVal !== "0" && italicVal !== "false" : Boolean(styleRule?.italic);

    const uEl = rPr ? firstChild(rPr, "u") : null;
    const uVal = getAttr(uEl, "val");
    const underline = Boolean(uEl && uVal !== "none");

    const colorEl = rPr ? firstChild(rPr, "color") : null;
    const colorVal = getAttr(colorEl, "val");
    const colorHex =
      colorVal && colorVal !== "auto"
        ? normalizeHexColor(colorVal)
        : styleRule?.colorHex ?? "#111827";

    const rFontsEl = rPr ? firstChild(rPr, "rFonts") : null;
    const fontFamily =
      getAttr(rFontsEl, "ascii") ||
      getAttr(rFontsEl, "hAnsi") ||
      styleRule?.fontFamily ||
      "Calibri";

    // Extract text, tabs, breaks, and embedded drawings
    for (const child of childElements(node)) {
      const tag = localTagName(child);
      if (tag === "t") {
        const txt = child.textContent ?? "";
        if (txt.length > 0) {
          runs.push({
            text: txt,
            bold,
            italic,
            underline,
            fontSizePt,
            fontFamily,
            colorHex,
          });
        }
      } else if (tag === "tab") {
        runs.push({
          text: "    ",
          bold,
          italic,
          underline,
          fontSizePt,
          fontFamily,
          colorHex,
        });
      } else if (tag === "br") {
        runs.push({
          text: "\n",
          bold,
          italic,
          underline,
          fontSizePt,
          fontFamily,
          colorHex,
        });
      } else if (tag === "drawing" || tag === "pict") {
        const blips = descendants(child, "blip");
        const extentEl = descendants(child, "extent")[0] ?? null;
        const cxEmu = Number.parseInt(getAttr(extentEl, "cx") || "0", 10);
        const cyEmu = Number.parseInt(getAttr(extentEl, "cy") || "0", 10);
        const widthPt = cxEmu > 0 ? cxEmu / 12700 : 240;
        const heightPt = cyEmu > 0 ? cyEmu / 12700 : 160;

        for (const blip of blips) {
          const rId = getAttr(blip, "embed");
          if (!rId) continue;
          const mediaPath = relsMap.get(rId);
          if (!mediaPath) continue;

          let decoded = mediaCache.get(mediaPath);
          if (decoded === undefined) {
            const zipEntry = zip.file(mediaPath);
            if (zipEntry) {
              const bytes = await zipEntry.async("uint8array");
              decoded = await bytesToPngOrJpegDataUrl(bytes, mediaPath);
            } else {
              decoded = null;
            }
            mediaCache.set(mediaPath, decoded);
          }
          if (decoded) {
            images.push({
              dataUrl: decoded.dataUrl,
              format: decoded.format,
              widthPt,
              heightPt,
            });
          }
        }
      }
    }
  };

  for (const child of childElements(pEl)) {
    const tag = localTagName(child);
    if (tag === "r") {
      await processRunNode(child);
    } else if (tag === "hyperlink") {
      for (const hChild of childElements(child, "r")) {
        await processRunNode(hChild);
      }
    }
  }

  return {
    kind: "paragraph",
    headingLevel: styleRule?.headingLevel ?? 0,
    align,
    bulletPrefix,
    spaceBeforePt,
    spaceAfterPt,
    runs,
    images,
  };
}

export async function convertDocxToPdf(
  docxBytes: Uint8Array,
  onProgress?: (status: string) => void
): Promise<DocxConversionResult> {
  onProgress?.("Reading Word (.docx) structure...");
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlText = await zip.file("word/document.xml")?.async("string");
  if (!docXmlText) {
    throw new Error("Invalid .docx file: word/document.xml was not found.");
  }

  const stylesXmlText = await zip.file("word/styles.xml")?.async("string");
  const numberingXmlText = await zip.file("word/numbering.xml")?.async("string");
  const relsXmlText = await zip.file("word/_rels/document.xml.rels")?.async("string");

  const stylesMap = parseStylesMap(stylesXmlText);
  const numFormats = parseNumberingFormats(numberingXmlText);
  const relsMap = buildRelsMap(relsXmlText, "word");
  const mediaCache = new Map<string, { dataUrl: string; format: "PNG" | "JPEG" } | null>();
  const listCounters = new Map<string, number>();

  const docXml = parseXml(docXmlText);
  const bodyEl = descendants(docXml, "body")[0];
  if (!bodyEl) {
    throw new Error("Could not find document body inside .docx.");
  }

  // Page size and margins from final sectPr
  const sectPr = firstChild(bodyEl, "sectPr") ?? descendants(docXml, "sectPr").pop() ?? null;
  const pgSz = sectPr ? firstChild(sectPr, "pgSz") : null;
  const pgMar = sectPr ? firstChild(sectPr, "pgMar") : null;

  const pageWidthMm = twipsToMm(getAttr(pgSz, "w"), 210);
  const pageHeightMm = twipsToMm(getAttr(pgSz, "h"), 297);
  const marginTopMm = Math.max(10, twipsToMm(getAttr(pgMar, "top"), 20));
  const marginBottomMm = Math.max(10, twipsToMm(getAttr(pgMar, "bottom"), 20));
  const marginLeftMm = Math.max(10, twipsToMm(getAttr(pgMar, "left"), 20));
  const marginRightMm = Math.max(10, twipsToMm(getAttr(pgMar, "right"), 20));

  const blocks: DocxBlock[] = [];
  let tableCount = 0;
  let imageCount = 0;

  for (const child of childElements(bodyEl)) {
    const tag = localTagName(child);
    if (tag === "p") {
      const pBlock = await parseParagraphElement(
        child,
        stylesMap,
        numFormats,
        relsMap,
        zip,
        listCounters,
        mediaCache
      );
      imageCount += pBlock.images.length;
      blocks.push(pBlock);
    } else if (tag === "tbl") {
      tableCount += 1;
      const tblGrid = firstChild(child, "tblGrid");
      const gridCols = tblGrid ? childElements(tblGrid, "gridCol") : [];
      const rawWidths = gridCols.map((g) => Number.parseInt(getAttr(g, "w") || "1000", 10));
      const sumW = rawWidths.reduce((a, b) => a + b, 0);

      const rows: DocxTableCellData[][] = [];
      for (const tr of childElements(child, "tr")) {
        const cells: DocxTableCellData[] = [];
        for (const tc of childElements(tr, "tc")) {
          const tcPr = firstChild(tc, "tcPr");
          const shdEl = tcPr ? firstChild(tcPr, "shd") : null;
          const fillAttr = getAttr(shdEl, "fill");
          const fillHex =
            fillAttr && fillAttr !== "auto" ? normalizeHexColor(fillAttr, "#FFFFFF") : null;

          const cellParas: DocxParagraphBlock[] = [];
          for (const tcP of childElements(tc, "p")) {
            const pBlock = await parseParagraphElement(
              tcP,
              stylesMap,
              numFormats,
              relsMap,
              zip,
              listCounters,
              mediaCache
            );
            imageCount += pBlock.images.length;
            cellParas.push(pBlock);
          }
          cells.push({ fillHex, paragraphs: cellParas });
        }
        if (cells.length > 0) rows.push(cells);
      }

      const maxCols = Math.max(1, ...rows.map((r) => r.length));
      const colWidthsPct =
        sumW > 0 && rawWidths.length === maxCols
          ? rawWidths.map((w) => w / sumW)
          : Array.from({ length: maxCols }, () => 1 / maxCols);

      blocks.push({ kind: "table", colWidthsPct, rows });
    }
  }

  onProgress?.("Rendering formatted PDF pages...");
  const { jsPDF } = await import("jspdf");
  const isLandscape = pageWidthMm > pageHeightMm;
  const pdf = new jsPDF({
    orientation: isLandscape ? "landscape" : "portrait",
    unit: "mm",
    format: [pageWidthMm, pageHeightMm],
  });

  const contentWidthMm = Math.max(40, pageWidthMm - marginLeftMm - marginRightMm);
  let cursorY = marginTopMm;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeightMm - marginBottomMm) {
      pdf.addPage([pageWidthMm, pageHeightMm], isLandscape ? "landscape" : "portrait");
      cursorY = marginTopMm;
    }
  };

  for (const block of blocks) {
    if (block.kind === "paragraph") {
      // Embedded images in paragraph
      for (const img of block.images) {
        const ptToMm = 25.4 / 72;
        let wMm = img.widthPt * ptToMm;
        let hMm = img.heightPt * ptToMm;
        if (wMm > contentWidthMm) {
          const ratio = contentWidthMm / Math.max(1, wMm);
          wMm *= ratio;
          hMm *= ratio;
        }
        const maxPageBodyH = pageHeightMm - marginTopMm - marginBottomMm;
        if (hMm > maxPageBodyH) {
          const ratio = maxPageBodyH / Math.max(1, hMm);
          wMm *= ratio;
          hMm *= ratio;
        }
        ensureSpace(hMm + 2);
        const imgX =
          block.align === "center"
            ? marginLeftMm + (contentWidthMm - wMm) / 2
            : block.align === "right"
              ? marginLeftMm + contentWidthMm - wMm
              : marginLeftMm;
        pdf.addImage(img.dataUrl, img.format, imgX, cursorY, wMm, hMm);
        cursorY += hMm + 3;
      }

      const combinedText = block.runs.map((r) => r.text).join("");
      if (!combinedText.trim()) {
        cursorY += 3.5;
        continue;
      }

      const leadRun = block.runs[0];
      const ptSize = leadRun?.fontSizePt ?? 11;
      const fontName = mapOfficeFontToJsPdf(leadRun?.fontFamily);
      const fontStyle =
        leadRun?.bold && leadRun?.italic
          ? "bolditalic"
          : leadRun?.bold
            ? "bold"
            : leadRun?.italic
              ? "italic"
              : "normal";

      pdf.setFont(fontName, fontStyle);
      pdf.setFontSize(ptSize);
      const [r, g, b] = hexToRgb255(leadRun?.colorHex ?? "#111827");
      pdf.setTextColor(r, g, b);

      const indentMm = block.bulletPrefix ? 6 : 0;
      const lineHeightMm = Math.max(4.4, ptSize * 0.43);
      cursorY += Math.min(8, block.spaceBeforePt * 0.35);

      const textToWrap = block.bulletPrefix
        ? `${block.bulletPrefix} ${combinedText.trim()}`
        : combinedText.replace(/\n+/g, " ").trim();
      const lines = pdf.splitTextToSize(textToWrap, Math.max(20, contentWidthMm - indentMm)) as string[];

      lines.forEach((line, lineIdx) => {
        ensureSpace(lineHeightMm);
        const xBase = marginLeftMm + (lineIdx > 0 && block.bulletPrefix ? 4 : 0);
        if (block.align === "center") {
          pdf.text(line, marginLeftMm + contentWidthMm / 2, cursorY + lineHeightMm * 0.72, {
            align: "center",
          });
        } else if (block.align === "right") {
          pdf.text(line, marginLeftMm + contentWidthMm, cursorY + lineHeightMm * 0.72, {
            align: "right",
          });
        } else {
          pdf.text(line, xBase, cursorY + lineHeightMm * 0.72);
        }
        cursorY += lineHeightMm;
      });

      cursorY += Math.min(6, block.spaceAfterPt * 0.35);
    } else {
      // Table layout
      const colWidthsMm = block.colWidthsPct.map((pct) => pct * contentWidthMm);
      const cellLineH = 4.5;

      for (let rIdx = 0; rIdx < block.rows.length; rIdx += 1) {
        const row = block.rows[rIdx];
        const cellLinesPerCol: { lines: string[]; bold: boolean; color: string }[] = [];

        for (let cIdx = 0; cIdx < colWidthsMm.length; cIdx += 1) {
          const cell = row[cIdx];
          const text = cell
            ? cell.paragraphs.map((p) => p.runs.map((ru) => ru.text).join("")).join("\n").trim()
            : "";
          const firstRun = cell?.paragraphs[0]?.runs[0];
          const fontSize = Math.min(11, firstRun?.fontSizePt ?? 10);
          pdf.setFont(mapOfficeFontToJsPdf(firstRun?.fontFamily), firstRun?.bold ? "bold" : "normal");
          pdf.setFontSize(fontSize);
          const wrapped = text
            ? (pdf.splitTextToSize(text, Math.max(8, colWidthsMm[cIdx] - 4)) as string[])
            : [];
          cellLinesPerCol.push({
            lines: wrapped,
            bold: Boolean(firstRun?.bold || rIdx === 0),
            color: firstRun?.colorHex ?? "#111827",
          });
        }

        const maxLines = Math.max(1, ...cellLinesPerCol.map((c) => c.lines.length));
        const rowH = maxLines * cellLineH + 4;
        ensureSpace(rowH);

        let cellX = marginLeftMm;
        for (let cIdx = 0; cIdx < colWidthsMm.length; cIdx += 1) {
          const cw = colWidthsMm[cIdx];
          const cell = row[cIdx];
          const meta = cellLinesPerCol[cIdx];

          if (cell?.fillHex) {
            const [fr, fg, fb] = hexToRgb255(cell.fillHex);
            pdf.setFillColor(fr, fg, fb);
            pdf.setDrawColor(203, 213, 225);
            pdf.rect(cellX, cursorY, cw, rowH, "FD");
          } else if (rIdx === 0) {
            pdf.setFillColor(248, 250, 252);
            pdf.setDrawColor(203, 213, 225);
            pdf.rect(cellX, cursorY, cw, rowH, "FD");
          } else {
            pdf.setDrawColor(203, 213, 225);
            pdf.rect(cellX, cursorY, cw, rowH, "S");
          }

          pdf.setFont("helvetica", meta.bold ? "bold" : "normal");
          pdf.setFontSize(9.5);
          const [tr, tg, tb] = hexToRgb255(meta.color);
          pdf.setTextColor(tr, tg, tb);
          meta.lines.forEach((line, lIdx) => {
            pdf.text(line, cellX + 2, cursorY + 4.8 + lIdx * cellLineH);
          });

          cellX += cw;
        }
        cursorY += rowH;
      }

      cursorY += 4;
    }
  }

  const outArrayBuffer = pdf.output("arraybuffer");
  return {
    pdfBytes: new Uint8Array(outArrayBuffer),
    blocks,
    pageWidthMm,
    pageHeightMm,
    tableCount,
    imageCount,
  };
}
