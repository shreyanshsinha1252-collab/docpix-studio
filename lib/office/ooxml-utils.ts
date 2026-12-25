export function parseXml(xmlText: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(xmlText, "application/xml");
}

export function localTagName(node: Element): string {
  return node.localName || node.tagName.split(":").pop() || node.tagName;
}

export function childElements(parent: Element, localName?: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (!localName || localTagName(child) === localName) {
      out.push(child);
    }
  }
  return out;
}

export function firstChild(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (localTagName(child) === localName) {
      return child;
    }
  }
  return null;
}

export function descendants(root: Document | Element, localName: string): Element[] {
  const matches: Element[] = [];
  const all = root.getElementsByTagName("*");
  for (let i = 0; i < all.length; i += 1) {
    if (localTagName(all[i]) === localName) {
      matches.push(all[i]);
    }
  }
  return matches;
}

export function getAttr(el: Element | null, attrLocalName: string): string | null {
  if (!el) return null;
  for (let i = 0; i < el.attributes.length; i += 1) {
    const attr = el.attributes[i];
    const name = attr.localName || attr.name.split(":").pop() || attr.name;
    if (name === attrLocalName) return attr.value;
  }
  return null;
}

export function normalizeZipTarget(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const stack = baseDir.split("/").filter(Boolean);
  for (const part of target.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

export function normalizeHexColor(raw: string | null | undefined, fallback = "#111827"): string {
  if (!raw) return fallback;
  const clean = raw.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split("")
      .map((c) => c + c)
      .join("")
      .toLowerCase()}`;
  }
  return fallback;
}

export function hexToRgb255(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex).slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

export function mapOfficeFontToJsPdf(fontName?: string | null): "helvetica" | "times" | "courier" {
  if (!fontName) return "helvetica";
  const f = fontName.toLowerCase();
  if (
    f.includes("times") ||
    f.includes("georgia") ||
    f.includes("garamond") ||
    f.includes("cambria") ||
    f.includes("palatino") ||
    f.includes("serif")
  ) {
    return "times";
  }
  if (
    f.includes("courier") ||
    f.includes("consolas") ||
    f.includes("monaco") ||
    f.includes("mono") ||
    f.includes("fira code") ||
    f.includes("jetbrains")
  ) {
    return "courier";
  }
  return "helvetica";
}

export function guessImageMime(filename: string): "image/png" | "image/jpeg" | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif") || lower.endsWith(".webp") || lower.endsWith(".bmp")) {
    return "image/png";
  }
  return null;
}

export async function bytesToPngOrJpegDataUrl(
  bytes: Uint8Array,
  filename: string
): Promise<{ dataUrl: string; format: "PNG" | "JPEG" } | null> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".emf") || lower.endsWith(".wmf")) {
    return null;
  }

  const mimeGuess =
    lower.endsWith(".jpg") || lower.endsWith(".jpeg")
      ? "image/jpeg"
      : lower.endsWith(".gif")
        ? "image/gif"
        : lower.endsWith(".webp")
          ? "image/webp"
          : lower.endsWith(".bmp")
            ? "image/bmp"
            : "image/png";

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeGuess });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode embedded image."));
      el.src = objectUrl;
    });

    if (mimeGuess === "image/jpeg" || mimeGuess === "image/png") {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      if (mimeGuess === "image/jpeg") {
        return { dataUrl: canvas.toDataURL("image/jpeg", 0.92), format: "JPEG" };
      }
      return { dataUrl: canvas.toDataURL("image/png"), format: "PNG" };
    }

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return { dataUrl: canvas.toDataURL("image/png"), format: "PNG" };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function buildRelsMap(relsXmlText: string | undefined, baseDir: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!relsXmlText) return map;
  const doc = parseXml(relsXmlText);
  const rels = descendants(doc, "Relationship");
  for (const rel of rels) {
    const id = getAttr(rel, "Id");
    const target = getAttr(rel, "Target");
    const targetMode = getAttr(rel, "TargetMode");
    if (id && target && targetMode !== "External") {
      map.set(id, normalizeZipTarget(baseDir, target));
    }
  }
  return map;
}
