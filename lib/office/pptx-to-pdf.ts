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

export interface SlideRun {
  text: string;
  fontSizePt: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  colorHex: string;
}

export interface SlideParagraph {
  align: "left" | "center" | "right";
  bullet: boolean;
  runs: SlideRun[];
}

export interface SlideShapeElement {
  kind: "shape";
  shapeType: "rect" | "roundRect" | "ellipse" | "line" | "textbox";
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  fillHex: string | null;
  strokeHex: string | null;
  strokeWidthPt: number;
  paragraphs: SlideParagraph[];
}

export interface SlideImageElement {
  kind: "image";
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  dataUrl: string;
  format: "PNG" | "JPEG";
}

export interface SlideTableCell {
  fillHex: string | null;
  paragraphs: SlideParagraph[];
}

export interface SlideTableElement {
  kind: "table";
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  colWidthsMm: number[];
  rowHeightsMm: number[];
  rows: SlideTableCell[][];
}

export type SlideElement = SlideShapeElement | SlideImageElement | SlideTableElement;

export interface ParsedSlide {
  slideNumber: number;
  widthMm: number;
  heightMm: number;
  backgroundHex: string;
  backgroundImage: { dataUrl: string; format: "PNG" | "JPEG" } | null;
  elements: SlideElement[];
}

export interface PptxConversionResult {
  pdfBytes: Uint8Array;
  slides: ParsedSlide[];
  widthMm: number;
  heightMm: number;
}

const EMU_PER_MM = 36000;

function emuToMm(val: string | null, fallback = 0): number {
  if (!val) return fallback;
  const n = Number.parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return n / EMU_PER_MM;
}

function parseThemeColors(themeXmlText: string | undefined): Map<string, string> {
  const map = new Map<string, string>([
    ["dk1", "#111827"],
    ["lt1", "#ffffff"],
    ["dk2", "#1e293b"],
    ["lt2", "#f1f5f9"],
    ["tx1", "#111827"],
    ["bg1", "#ffffff"],
    ["tx2", "#334155"],
    ["bg2", "#f8fafc"],
    ["accent1", "#2563eb"],
    ["accent2", "#dc2626"],
    ["accent3", "#059669"],
    ["accent4", "#7c3aed"],
    ["accent5", "#0891b2"],
    ["accent6", "#ea580c"],
  ]);
  if (!themeXmlText) return map;

  const doc = parseXml(themeXmlText);
  const clrScheme = descendants(doc, "clrScheme")[0];
  if (!clrScheme) return map;

  for (const child of childElements(clrScheme)) {
    const key = localTagName(child);
    const srgb = firstChild(child, "srgbClr");
    const sys = firstChild(child, "sysClr");
    const hex = getAttr(srgb, "val") || getAttr(sys, "lastClr");
    if (hex) {
      map.set(key, normalizeHexColor(hex));
    }
  }

  // Standard PowerPoint aliases
  map.set("tx1", map.get("dk1") ?? "#111827");
  map.set("bg1", map.get("lt1") ?? "#ffffff");
  map.set("tx2", map.get("dk2") ?? "#1e293b");
  map.set("bg2", map.get("lt2") ?? "#f1f5f9");
  return map;
}

function extractColorFromFill(fillParent: Element | null, themeColors: Map<string, string>): string | null {
  if (!fillParent) return null;
  if (firstChild(fillParent, "noFill")) return null;
  const solid = firstChild(fillParent, "solidFill");
  if (!solid) return null;
  const srgb = firstChild(solid, "srgbClr");
  if (srgb) {
    return normalizeHexColor(getAttr(srgb, "val"));
  }
  const scheme = firstChild(solid, "schemeClr");
  if (scheme) {
    const key = getAttr(scheme, "val");
    if (key && themeColors.has(key)) {
      return themeColors.get(key) ?? null;
    }
  }
  return null;
}

function parseParagraphsFromTxBody(
  txBody: Element | null,
  themeColors: Map<string, string>,
  defaultFontSizePt = 16
): SlideParagraph[] {
  if (!txBody) return [];
  const paragraphs: SlideParagraph[] = [];

  for (const pEl of childElements(txBody, "p")) {
    const pPr = firstChild(pEl, "pPr");
    const algn = getAttr(pPr, "algn");
    const align: SlideParagraph["align"] =
      algn === "ctr" ? "center" : algn === "r" ? "right" : "left";
    const bullet = Boolean(
      pPr && (firstChild(pPr, "buChar") || firstChild(pPr, "buAutoNum")) && !firstChild(pPr, "buNone")
    );

    const runs: SlideRun[] = [];
    for (const child of childElements(pEl)) {
      const tag = localTagName(child);
      if (tag === "r" || tag === "fld") {
        const tEl = firstChild(child, "t");
        const txt = tEl?.textContent ?? "";
        if (!txt) continue;

        const rPr = firstChild(child, "rPr");
        const szAttr = getAttr(rPr, "sz");
        const fontSizePt = szAttr ? Math.max(7, Number.parseInt(szAttr, 10) / 100) : defaultFontSizePt;
        const bold = getAttr(rPr, "b") === "1" || getAttr(rPr, "b") === "true";
        const italic = getAttr(rPr, "i") === "1" || getAttr(rPr, "i") === "true";
        const latin = rPr ? firstChild(rPr, "latin") : null;
        const fontFamily = getAttr(latin, "typeface") || "Arial";
        const colorHex = extractColorFromFill(rPr, themeColors) ?? "#111827";

        runs.push({
          text: txt,
          fontSizePt,
          fontFamily,
          bold,
          italic,
          colorHex,
        });
      }
    }

    if (runs.length > 0) {
      paragraphs.push({ align, bullet, runs });
    }
  }

  return paragraphs;
}

export async function convertPptxToPdf(
  pptxBytes: Uint8Array,
  onProgress?: (status: string) => void
): Promise<PptxConversionResult> {
  onProgress?.("Reading PowerPoint (.pptx) archive...");
  const zip = await JSZip.loadAsync(pptxBytes);

  const presXmlText = await zip.file("ppt/presentation.xml")?.async("string");
  if (!presXmlText) {
    throw new Error("Invalid .pptx file: ppt/presentation.xml was not found.");
  }

  const presDoc = parseXml(presXmlText);
  const presRels = buildRelsMap(
    await zip.file("ppt/_rels/presentation.xml.rels")?.async("string"),
    "ppt"
  );
  const themeColors = parseThemeColors(
    await zip.file("ppt/theme/theme1.xml")?.async("string")
  );

  // Slide dimensions (default 16:9 widescreen 13.333 × 7.5 in)
  const sldSz = descendants(presDoc, "sldSz")[0] ?? null;
  const widthMm = emuToMm(getAttr(sldSz, "cx"), 338.67);
  const heightMm = emuToMm(getAttr(sldSz, "cy"), 190.5);

  // Ordered slides via sldIdLst
  const slidePaths: string[] = [];
  for (const sldId of descendants(presDoc, "sldId")) {
    const rId = getAttr(sldId, "id") && getAttr(sldId, "r:id") ? getAttr(sldId, "r:id") : null;
    // Try explicit relationship id lookup (localName "id" on r:id conflicts with "id" attribute)
    let relId: string | null = null;
    for (let i = 0; i < sldId.attributes.length; i += 1) {
      const attr = sldId.attributes[i];
      if (attr.name === "r:id" || attr.namespaceURI?.includes("relationships")) {
        relId = attr.value;
        break;
      }
    }
    const target = relId ? presRels.get(relId) : rId ? presRels.get(rId) : undefined;
    if (target) slidePaths.push(target);
  }

  if (slidePaths.length === 0) {
    // Fallback: sort slideN.xml numerically
    const fallbackFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number.parseInt(a.match(/\d+/)?.[0] ?? "0", 10);
        const nb = Number.parseInt(b.match(/\d+/)?.[0] ?? "0", 10);
        return na - nb;
      });
    slidePaths.push(...fallbackFiles);
  }

  const mediaCache = new Map<string, { dataUrl: string; format: "PNG" | "JPEG" } | null>();
  const loadMedia = async (mediaPath: string) => {
    if (mediaCache.has(mediaPath)) return mediaCache.get(mediaPath) ?? null;
    const entry = zip.file(mediaPath);
    if (!entry) {
      mediaCache.set(mediaPath, null);
      return null;
    }
    const decoded = await bytesToPngOrJpegDataUrl(await entry.async("uint8array"), mediaPath);
    mediaCache.set(mediaPath, decoded);
    return decoded;
  };

  const slides: ParsedSlide[] = [];

  for (let sIdx = 0; sIdx < slidePaths.length; sIdx += 1) {
    const slidePath = slidePaths[sIdx];
    onProgress?.(`Parsing slide ${sIdx + 1} of ${slidePaths.length}...`);

    const slideXmlText = await zip.file(slidePath)?.async("string");
    if (!slideXmlText) continue;

    const slideFile = slidePath.split("/").pop() ?? "slide1.xml";
    const slideRelsPath = `ppt/slides/_rels/${slideFile}.rels`;
    const slideRels = buildRelsMap(
      await zip.file(slideRelsPath)?.async("string"),
      "ppt/slides"
    );

    const slideDoc = parseXml(slideXmlText);
    const cSld = descendants(slideDoc, "cSld")[0] ?? null;

    // Background color or image
    let backgroundHex = "#ffffff";
    let backgroundImage: { dataUrl: string; format: "PNG" | "JPEG" } | null = null;
    const bgEl = cSld ? firstChild(cSld, "bg") : null;
    const bgPr = bgEl ? firstChild(bgEl, "bgPr") : null;
    if (bgPr) {
      const bgFill = extractColorFromFill(bgPr, themeColors);
      if (bgFill) backgroundHex = bgFill;
      const blipFill = firstChild(bgPr, "blipFill");
      const blip = blipFill ? firstChild(blipFill, "blip") : null;
      const rId = getAttr(blip, "embed");
      const target = rId ? slideRels.get(rId) : undefined;
      if (target) backgroundImage = await loadMedia(target);
    }

    const spTree = cSld ? firstChild(cSld, "spTree") : null;
    const elements: SlideElement[] = [];

    if (spTree) {
      for (const node of childElements(spTree)) {
        const tag = localTagName(node);

        if (tag === "sp") {
          const spPr = firstChild(node, "spPr");
          const xfrm = spPr ? firstChild(spPr, "xfrm") : null;
          const off = xfrm ? firstChild(xfrm, "off") : null;
          const ext = xfrm ? firstChild(xfrm, "ext") : null;
          const xMm = emuToMm(getAttr(off, "x"));
          const yMm = emuToMm(getAttr(off, "y"));
          const wMm = emuToMm(getAttr(ext, "cx"));
          const hMm = emuToMm(getAttr(ext, "cy"));

          const prstGeom = spPr ? firstChild(spPr, "prstGeom") : null;
          const prst = getAttr(prstGeom, "prst");
          const shapeType: SlideShapeElement["shapeType"] =
            prst === "ellipse"
              ? "ellipse"
              : prst === "roundRect"
                ? "roundRect"
                : prst === "line"
                  ? "line"
                  : prst === "rect"
                    ? "rect"
                    : "textbox";

          const fillHex = extractColorFromFill(spPr, themeColors);
          const lnEl = spPr ? firstChild(spPr, "ln") : null;
          const strokeHex = extractColorFromFill(lnEl, themeColors);
          const lnWidthEmu = Number.parseInt(getAttr(lnEl, "w") || "12700", 10);
          const strokeWidthPt = Math.max(0.5, lnWidthEmu / 12700);

          const nvSpPr = firstChild(node, "nvSpPr");
          const nvPr = nvSpPr ? firstChild(nvSpPr, "nvPr") : null;
          const ph = nvPr ? firstChild(nvPr, "ph") : null;
          const phType = getAttr(ph, "type");
          const defaultFontPt =
            phType === "ctrTitle" || phType === "title" ? 30 : phType === "subTitle" ? 18 : 16;

          const txBody = firstChild(node, "txBody");
          const paragraphs = parseParagraphsFromTxBody(txBody, themeColors, defaultFontPt);

          if (wMm > 0 || hMm > 0 || paragraphs.length > 0) {
            elements.push({
              kind: "shape",
              shapeType,
              xMm,
              yMm,
              wMm,
              hMm,
              fillHex,
              strokeHex,
              strokeWidthPt,
              paragraphs,
            });
          }
        } else if (tag === "pic") {
          const spPr = firstChild(node, "spPr");
          const xfrm = spPr ? firstChild(spPr, "xfrm") : null;
          const off = xfrm ? firstChild(xfrm, "off") : null;
          const ext = xfrm ? firstChild(xfrm, "ext") : null;
          const xMm = emuToMm(getAttr(off, "x"));
          const yMm = emuToMm(getAttr(off, "y"));
          const wMm = emuToMm(getAttr(ext, "cx"));
          const hMm = emuToMm(getAttr(ext, "cy"));

          const blipFill = firstChild(node, "blipFill");
          const blip = blipFill ? firstChild(blipFill, "blip") : null;
          const rId = getAttr(blip, "embed");
          const target = rId ? slideRels.get(rId) : undefined;
          const decoded = target ? await loadMedia(target) : null;

          if (decoded && wMm > 0 && hMm > 0) {
            elements.push({
              kind: "image",
              xMm,
              yMm,
              wMm,
              hMm,
              dataUrl: decoded.dataUrl,
              format: decoded.format,
            });
          }
        } else if (tag === "graphicFrame") {
          const xfrm = firstChild(node, "xfrm");
          const off = xfrm ? firstChild(xfrm, "off") : null;
          const ext = xfrm ? firstChild(xfrm, "ext") : null;
          const xMm = emuToMm(getAttr(off, "x"));
          const yMm = emuToMm(getAttr(off, "y"));
          const wMm = emuToMm(getAttr(ext, "cx"), 120);
          const hMm = emuToMm(getAttr(ext, "cy"), 60);

          const tblEl = descendants(node, "tbl")[0] ?? null;
          if (!tblEl) continue;

          const tblGrid = firstChild(tblEl, "tblGrid");
          const gridCols = tblGrid ? childElements(tblGrid, "gridCol") : [];
          const colWidthsMm = gridCols.map((g) => emuToMm(getAttr(g, "w"), wMm / Math.max(1, gridCols.length)));
          const trNodes = childElements(tblEl, "tr");
          const rowHeightsMm = trNodes.map((tr) => emuToMm(getAttr(tr, "h"), 10));

          const rows: SlideTableCell[][] = trNodes.map((tr) =>
            childElements(tr, "tc").map((tc) => {
              const tcPr = firstChild(tc, "tcPr");
              const fillHex = extractColorFromFill(tcPr, themeColors);
              const txBody = firstChild(tc, "txBody");
              const paragraphs = parseParagraphsFromTxBody(txBody, themeColors, 12);
              return { fillHex, paragraphs };
            })
          );

          elements.push({
            kind: "table",
            xMm,
            yMm,
            wMm,
            hMm,
            colWidthsMm:
              colWidthsMm.length > 0
                ? colWidthsMm
                : Array.from({ length: Math.max(1, rows[0]?.length ?? 1) }, () => wMm / Math.max(1, rows[0]?.length ?? 1)),
            rowHeightsMm,
            rows,
          });
        }
      }
    }

    slides.push({
      slideNumber: sIdx + 1,
      widthMm,
      heightMm,
      backgroundHex,
      backgroundImage,
      elements,
    });
  }

  onProgress?.("Rendering PowerPoint slides to vector PDF...");
  const { jsPDF } = await import("jspdf");
  const isLandscape = widthMm >= heightMm;
  const pdf = new jsPDF({
    orientation: isLandscape ? "landscape" : "portrait",
    unit: "mm",
    format: [widthMm, heightMm],
  });

  slides.forEach((slide, idx) => {
    if (idx > 0) {
      pdf.addPage([slide.widthMm, slide.heightMm], slide.widthMm >= slide.heightMm ? "landscape" : "portrait");
    }

    const [bgr, bgg, bgb] = hexToRgb255(slide.backgroundHex);
    pdf.setFillColor(bgr, bgg, bgb);
    pdf.rect(0, 0, slide.widthMm, slide.heightMm, "F");

    if (slide.backgroundImage) {
      pdf.addImage(
        slide.backgroundImage.dataUrl,
        slide.backgroundImage.format,
        0,
        0,
        slide.widthMm,
        slide.heightMm
      );
    }

    for (const el of slide.elements) {
      if (el.kind === "image") {
        pdf.addImage(el.dataUrl, el.format, el.xMm, el.yMm, el.wMm, el.hMm);
      } else if (el.kind === "shape") {
        if (el.shapeType === "line") {
          if (el.strokeHex) {
            const [sr, sg, sb] = hexToRgb255(el.strokeHex);
            pdf.setDrawColor(sr, sg, sb);
            pdf.setLineWidth(el.strokeWidthPt * 0.35);
            pdf.line(el.xMm, el.yMm, el.xMm + el.wMm, el.yMm + el.hMm);
          }
          continue;
        }

        if (el.fillHex || el.strokeHex) {
          const styleMode = el.fillHex && el.strokeHex ? "FD" : el.fillHex ? "F" : "S";
          if (el.fillHex) {
            const [fr, fg, fb] = hexToRgb255(el.fillHex);
            pdf.setFillColor(fr, fg, fb);
          }
          if (el.strokeHex) {
            const [sr, sg, sb] = hexToRgb255(el.strokeHex);
            pdf.setDrawColor(sr, sg, sb);
            pdf.setLineWidth(el.strokeWidthPt * 0.35);
          }

          if (el.shapeType === "ellipse") {
            pdf.ellipse(
              el.xMm + el.wMm / 2,
              el.yMm + el.hMm / 2,
              el.wMm / 2,
              el.hMm / 2,
              styleMode
            );
          } else if (el.shapeType === "roundRect") {
            pdf.roundedRect(el.xMm, el.yMm, el.wMm, el.hMm, 3, 3, styleMode);
          } else {
            pdf.rect(el.xMm, el.yMm, el.wMm, el.hMm, styleMode);
          }
        }

        let textY = el.yMm + 3;
        const padX = 2.5;
        const boxTextW = Math.max(10, el.wMm - padX * 2);

        for (const para of el.paragraphs) {
          const firstRun = para.runs[0];
          const textStr = `${para.bullet ? "• " : ""}${para.runs.map((r) => r.text).join("")}`;
          if (!textStr.trim()) {
            textY += 4;
            continue;
          }
          const pt = firstRun?.fontSizePt ?? 16;
          pdf.setFont(
            mapOfficeFontToJsPdf(firstRun?.fontFamily),
            firstRun?.bold && firstRun?.italic
              ? "bolditalic"
              : firstRun?.bold
                ? "bold"
                : firstRun?.italic
                  ? "italic"
                  : "normal"
          );
          pdf.setFontSize(pt);
          const [tr, tg, tb] = hexToRgb255(firstRun?.colorHex ?? "#111827");
          pdf.setTextColor(tr, tg, tb);

          const lines = pdf.splitTextToSize(textStr, boxTextW) as string[];
          const lineStepMm = Math.max(4.5, pt * 0.42);
          for (const line of lines) {
            if (textY > el.yMm + el.hMm + 2) break;
            if (para.align === "center") {
              pdf.text(line, el.xMm + el.wMm / 2, textY + lineStepMm * 0.72, { align: "center" });
            } else if (para.align === "right") {
              pdf.text(line, el.xMm + el.wMm - padX, textY + lineStepMm * 0.72, { align: "right" });
            } else {
              pdf.text(line, el.xMm + padX, textY + lineStepMm * 0.72);
            }
            textY += lineStepMm;
          }
          textY += 1.5;
        }
      } else if (el.kind === "table") {
        let rowY = el.yMm;
        for (let rIdx = 0; rIdx < el.rows.length; rIdx += 1) {
          const row = el.rows[rIdx];
          const rowH = Math.max(7, el.rowHeightsMm[rIdx] ?? 10);
          let colX = el.xMm;

          for (let cIdx = 0; cIdx < el.colWidthsMm.length; cIdx += 1) {
            const colW = el.colWidthsMm[cIdx] ?? 30;
            const cell = row[cIdx];
            if (cell?.fillHex) {
              const [fr, fg, fb] = hexToRgb255(cell.fillHex);
              pdf.setFillColor(fr, fg, fb);
              pdf.setDrawColor(203, 213, 225);
              pdf.rect(colX, rowY, colW, rowH, "FD");
            } else {
              pdf.setDrawColor(203, 213, 225);
              pdf.rect(colX, rowY, colW, rowH, "S");
            }

            const firstRun = cell?.paragraphs[0]?.runs[0];
            const cellTxt = cell?.paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join(" ").trim() ?? "";
            if (cellTxt) {
              const pt = Math.min(12, firstRun?.fontSizePt ?? 11);
              pdf.setFont(mapOfficeFontToJsPdf(firstRun?.fontFamily), firstRun?.bold ? "bold" : "normal");
              pdf.setFontSize(pt);
              const [tr, tg, tb] = hexToRgb255(firstRun?.colorHex ?? "#111827");
              pdf.setTextColor(tr, tg, tb);
              const wrapped = pdf.splitTextToSize(cellTxt, Math.max(6, colW - 3)) as string[];
              wrapped.slice(0, 3).forEach((line, lIdx) => {
                pdf.text(line, colX + 1.5, rowY + 4.5 + lIdx * 4);
              });
            }
            colX += colW;
          }
          rowY += rowH;
        }
      }
    }
  });

  return {
    pdfBytes: new Uint8Array(pdf.output("arraybuffer")),
    slides,
    widthMm,
    heightMm,
  };
}
