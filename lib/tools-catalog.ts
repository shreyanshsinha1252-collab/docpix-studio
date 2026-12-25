export type ToolCategory = "image" | "pdf";

export type ToolIconKey =
  | "resize"
  | "passport"
  | "convert"
  | "signature"
  | "scan"
  | "image-blur"
  | "merge"
  | "split"
  | "organizer"
  | "compress-pdf"
  | "rotate"
  | "watermark"
  | "images-to-pdf"
  | "pdf-to-images"
  | "pdf-editor"
  | "pdf-to-word"
  | "word-to-pdf"
  | "pdf-to-pptx"
  | "pptx-to-pdf"
  | "office";

export interface ToolDefinition {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  description: string;
  category: ToolCategory;
  suiteLabel: "Pi7 Image" | "iLovePDF" | "Document";
  icon: ToolIconKey;
  keywords: string[];
  accentBg: string;
  accentText: string;
  accentBorder: string;
  clientMode: "100% Browser" | "Browser + Optional Worker";
}

export const TOOLS_CATALOG: ToolDefinition[] = [
  {
    id: "image-resize-compress",
    href: "/tools/image-resize-compress",
    title: "Resize, DPI & Exam Optimizer",
    subtitle: "Pixels, %, cm/mm/in, DPI & KB/MB presets",
    description:
      "Resize by pixels, percentage, or print size; change 72–600 DPI metadata; and hit exact KB/MB targets with 1-click Photo, Signature & Thumb presets.",
    category: "image",
    suiteLabel: "Pi7 Image",
    icon: "resize",
    keywords: [
      "resize",
      "compress",
      "kb",
      "mb",
      "dpi",
      "cm",
      "mm",
      "inch",
      "px",
      "percentage",
      "exam",
      "pi7",
      "reduce size",
    ],
    accentBg: "bg-indigo-50 dark:bg-indigo-950/60",
    accentText: "text-indigo-700 dark:text-indigo-300",
    accentBorder: "border-indigo-200 dark:border-indigo-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "passport-photo",
    href: "/tools/passport-photo",
    title: "Passport & ID Photo Maker",
    subtitle: "Single/Sheet • A4, 4×6, 5×7 • Name & Date",
    description:
      "India Passport, PAN, Aadhaar, US/UK/EU Visa presets, solid/red/blue/transparent backdrops, Name & Date strip, and 300 DPI printable sheets.",
    category: "image",
    suiteLabel: "Pi7 Image",
    icon: "passport",
    keywords: [
      "passport",
      "id photo",
      "pan card",
      "aadhaar",
      "visa",
      "a4",
      "4x6",
      "5x7",
      "name date",
      "print sheet",
      "background removal",
      "pi7",
    ],
    accentBg: "bg-sky-50 dark:bg-sky-950/60",
    accentText: "text-sky-700 dark:text-sky-300",
    accentBorder: "border-sky-200 dark:border-sky-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "signature-enhancer",
    href: "/tools/signature-enhancer",
    title: "Signature Enhancer & PNG",
    subtitle: "Clean paper, darken ink & fit under KB",
    description:
      "Remove grey paper shadows to pure white or transparent PNG, darken ink to black or blue, auto-crop tightly, and export under exam KB limits.",
    category: "image",
    suiteLabel: "Pi7 Image",
    icon: "signature",
    keywords: ["signature", "sign", "transparent png", "exam form", "ink", "crop", "kb"],
    accentBg: "bg-emerald-50 dark:bg-emerald-950/60",
    accentText: "text-emerald-700 dark:text-emerald-300",
    accentBorder: "border-emerald-200 dark:border-emerald-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "scan-cleanup",
    href: "/tools/scan-cleanup",
    title: "Scan Cleanup & Perspective Crop",
    subtitle: "Deskew phone photos + B&W / Magic Color",
    description:
      "Straighten crooked document photos with 4-corner perspective warp and clean dim backgrounds using Crisp B&W or Magic Color filters.",
    category: "image",
    suiteLabel: "Pi7 Image",
    icon: "scan",
    keywords: ["scan", "camscanner", "perspective", "deskew", "bw", "magic color", "document"],
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    accentText: "text-amber-700 dark:text-amber-300",
    accentBorder: "border-amber-200 dark:border-amber-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "image-watermark-blur",
    href: "/tools/image-watermark-blur",
    title: "Image Watermark & Blur / Redact",
    subtitle: "Blur Aadhaar/phone numbers + text/logo stamp",
    description:
      "Paint blur or pixelate boxes over sensitive ID numbers before sharing, and add custom text or logo watermarks with opacity, rotation & tiling.",
    category: "image",
    suiteLabel: "Pi7 Image",
    icon: "image-blur",
    keywords: ["blur", "pixelate", "redact", "aadhaar", "watermark", "mask", "privacy", "stamp"],
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    accentText: "text-rose-700 dark:text-rose-300",
    accentBorder: "border-rose-200 dark:border-rose-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "image-converter",
    href: "/tools/image-converter",
    title: "Batch Image Converter",
    subtitle: "Convert multiple JPG, PNG & WEBP → ZIP",
    description:
      "Batch convert single or multiple images between JPG, PNG, and WEBP in your browser with transparency matte fill and single-ZIP download.",
    category: "image",
    suiteLabel: "Pi7 Image",
    icon: "convert",
    keywords: ["jpg", "jpeg", "png", "webp", "convert", "format", "batch", "zip"],
    accentBg: "bg-violet-50 dark:bg-violet-950/60",
    accentText: "text-violet-700 dark:text-violet-300",
    accentBorder: "border-violet-200 dark:border-violet-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-merge",
    href: "/tools/pdf-merge",
    title: "Merge PDFs",
    subtitle: "Combine & reorder multiple PDF files",
    description:
      "Add multiple PDFs, drag or move files into your preferred sequence, inspect page counts, and merge into a single clean document.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "merge",
    keywords: ["merge", "combine", "join", "pdf", "ilovepdf"],
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    accentText: "text-rose-700 dark:text-rose-300",
    accentBorder: "border-rose-200 dark:border-rose-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-split",
    href: "/tools/pdf-split",
    title: "Split & Extract PDF",
    subtitle: "Pick pages, ranges or burst to ZIP",
    description:
      "Preview every page, select specific pages or ranges (e.g. 1-3, 5), or split a document into individual PDFs exported as a ZIP archive.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "split",
    keywords: ["split", "extract", "pages", "range", "burst", "pdf", "zip"],
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    accentText: "text-amber-700 dark:text-amber-300",
    accentBorder: "border-amber-200 dark:border-amber-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-organizer",
    href: "/tools/pdf-organizer",
    title: "PDF Page Organizer",
    subtitle: "Reorder, delete blanks, borders & page numbers",
    description:
      "Drag-and-drop reorder PDF pages, rotate, auto-detect & delete blank pages, and stamp crisp page borders or page numbers.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "organizer",
    keywords: ["organize", "reorder", "blank page", "page numbers", "borders", "delete page"],
    accentBg: "bg-indigo-50 dark:bg-indigo-950/60",
    accentText: "text-indigo-700 dark:text-indigo-300",
    accentBorder: "border-indigo-200 dark:border-indigo-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-compress",
    href: "/tools/pdf-compress",
    title: "Compress PDF",
    subtitle: "Low / Recommended / High & Target KB/MB",
    description:
      "Reduce PDF size using Low/Recommended/High presets, lossless vector-safe optimization, or best-effort KB/MB target auto-fitting.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "compress-pdf",
    keywords: ["compress", "shrink", "reduce", "pdf", "optimize", "dpi", "target size"],
    accentBg: "bg-emerald-50 dark:bg-emerald-950/60",
    accentText: "text-emerald-700 dark:text-emerald-300",
    accentBorder: "border-emerald-200 dark:border-emerald-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-rotate",
    href: "/tools/pdf-rotate",
    title: "Rotate PDF",
    subtitle: "Rotate all or individual pages",
    description:
      "Preview page thumbnails and rotate individual pages or the whole PDF by 90°, 180°, or 270° before saving.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "rotate",
    keywords: ["rotate", "orientation", "landscape", "portrait", "pdf"],
    accentBg: "bg-orange-50 dark:bg-orange-950/60",
    accentText: "text-orange-700 dark:text-orange-300",
    accentBorder: "border-orange-200 dark:border-orange-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-watermark",
    href: "/tools/pdf-watermark",
    title: "Watermark PDF",
    subtitle: "Custom text or logo stamp with live preview",
    description:
      "Add diagonal, tiled, or corner text and logo watermarks with custom opacity, color, size, and page range.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "watermark",
    keywords: ["watermark", "stamp", "confidential", "logo", "overlay", "pdf"],
    accentBg: "bg-cyan-50 dark:bg-cyan-950/60",
    accentText: "text-cyan-700 dark:text-cyan-300",
    accentBorder: "border-cyan-200 dark:border-cyan-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "images-to-pdf",
    href: "/tools/images-to-pdf",
    title: "Images to PDF",
    subtitle: "JPG, PNG & WEBP to A4, Letter or Auto PDF",
    description:
      "Combine ordered photos or scans into a single PDF with selectable page size, orientation, and clean margins.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "images-to-pdf",
    keywords: ["images to pdf", "jpg to pdf", "png to pdf", "webp to pdf", "scan"],
    accentBg: "bg-fuchsia-50 dark:bg-fuchsia-950/60",
    accentText: "text-fuchsia-700 dark:text-fuchsia-300",
    accentBorder: "border-fuchsia-200 dark:border-fuchsia-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-to-images",
    href: "/tools/pdf-to-images",
    title: "PDF to PNG / JPG",
    subtitle: "Render PDF pages at up to 300 DPI",
    description:
      "Preview PDF pages cleanly in the browser and export high-resolution PNG or JPG images individually or as a ZIP archive.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "pdf-to-images",
    keywords: ["pdf to png", "pdf to jpg", "pdf to image", "export pages", "render", "zip"],
    accentBg: "bg-teal-50 dark:bg-teal-950/60",
    accentText: "text-teal-700 dark:text-teal-300",
    accentBorder: "border-teal-200 dark:border-teal-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-editor",
    href: "/tools/pdf-editor",
    title: "PDF Overlay, Blur & Redact",
    subtitle: "Text notes, highlights, blur box & redaction",
    description:
      "Place text overlays, highlights, freehand notes, blur boxes, and solid redaction boxes with an optional page-flatten mode.",
    category: "pdf",
    suiteLabel: "iLovePDF",
    icon: "pdf-editor",
    keywords: ["edit pdf", "annotate", "redact", "blur", "text overlay", "highlight", "draw"],
    accentBg: "bg-slate-100 dark:bg-slate-800",
    accentText: "text-slate-800 dark:text-slate-200",
    accentBorder: "border-slate-300 dark:border-slate-700",
    clientMode: "100% Browser",
  },
  {
    id: "pdf-to-word",
    href: "/tools/pdf-to-word",
    title: "PDF to Word (.docx)",
    subtitle: "Editable headings, tables or exact pages",
    description:
      "Convert PDF documents to Word (.docx) right in your browser—extracting headings, bold/italic text, and tables, or exact visual page snapshots.",
    category: "pdf",
    suiteLabel: "Document",
    icon: "pdf-to-word",
    keywords: ["pdf to word", "pdf to docx", "docx", "word", "ilovepdf"],
    accentBg: "bg-blue-50 dark:bg-blue-950/60",
    accentText: "text-blue-700 dark:text-blue-300",
    accentBorder: "border-blue-200 dark:border-blue-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "word-to-pdf",
    href: "/tools/word-to-pdf",
    title: "Word to PDF (.docx / .doc)",
    subtitle: "Preserve headings, tables, fonts & images",
    description:
      "Convert .docx documents to crisp, selectable PDFs locally in your browser with live preview, plus optional worker fallback for legacy .doc files.",
    category: "pdf",
    suiteLabel: "Document",
    icon: "word-to-pdf",
    keywords: ["word to pdf", "docx to pdf", "doc to pdf", "word", "docx", "doc"],
    accentBg: "bg-indigo-50 dark:bg-indigo-950/60",
    accentText: "text-indigo-700 dark:text-indigo-300",
    accentBorder: "border-indigo-200 dark:border-indigo-800/70",
    clientMode: "Browser + Optional Worker",
  },
  {
    id: "pdf-to-powerpoint",
    href: "/tools/pdf-to-powerpoint",
    title: "PDF to PowerPoint (.pptx)",
    subtitle: "Editable slides or crisp visual deck",
    description:
      "Turn PDF pages into PowerPoint (.pptx) presentations with matching slide aspect ratios, speaker notes, and editable text boxes & tables.",
    category: "pdf",
    suiteLabel: "Document",
    icon: "pdf-to-pptx",
    keywords: ["pdf to powerpoint", "pdf to pptx", "slides", "presentation", "pptx"],
    accentBg: "bg-orange-50 dark:bg-orange-950/60",
    accentText: "text-orange-700 dark:text-orange-300",
    accentBorder: "border-orange-200 dark:border-orange-800/70",
    clientMode: "100% Browser",
  },
  {
    id: "powerpoint-to-pdf",
    href: "/tools/powerpoint-to-pdf",
    title: "PowerPoint to PDF (.pptx / .ppt)",
    subtitle: "Preserve slide layouts, shapes & tables",
    description:
      "Convert .pptx presentations to vector PDF slides locally in your browser with live slide preview, plus optional worker fallback for legacy .ppt files.",
    category: "pdf",
    suiteLabel: "Document",
    icon: "pptx-to-pdf",
    keywords: ["powerpoint to pdf", "pptx to pdf", "ppt to pdf", "slides", "deck"],
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    accentText: "text-rose-700 dark:text-rose-300",
    accentBorder: "border-rose-200 dark:border-rose-800/70",
    clientMode: "Browser + Optional Worker",
  },
  {
    id: "office-converter",
    href: "/tools/office-converter",
    title: "Office & Text Converter",
    subtitle: "Client TXT/MD/CSV to PDF + optional worker",
    description:
      "Convert TXT, Markdown, and CSV files to formatted PDFs right in the browser, or connect an optional external LibreOffice worker for DOCX/PPTX/XLSX.",
    category: "pdf",
    suiteLabel: "Document",
    icon: "office",
    keywords: ["office", "txt", "markdown", "csv", "docx", "pptx", "xlsx", "word", "excel"],
    accentBg: "bg-blue-50 dark:bg-blue-950/60",
    accentText: "text-blue-700 dark:text-blue-300",
    accentBorder: "border-blue-200 dark:border-blue-800/70",
    clientMode: "Browser + Optional Worker",
  },
];
