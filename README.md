# DocPix Studio

**DocPix Studio** is a free, privacy-first, 100% client-side-first Next.js (App Router) toolkit combining the workflows of **Pi7 Image**, **iLovePDF**, **Signature & Document Scan Cleanup**, and bidirectional **Word / PowerPoint ↔ PDF** conversion — with full **Light / Dark / System** theme support. All core image, PDF, scan, and OOXML document operations run directly in the user's browser without uploading files to external servers.

## Features (20 Studio Tools)

### Image, Signature & Scan Tools (Pi7-style)
- **Resize, DPI & Exam Optimizer (`/tools/image-resize-compress`)**: Resize by pixels, percentage (`10–200%`), or physical print size (`cm`/`mm`/`inch`); change DPI metadata (`72`–`600 DPI`) without distorting pixels; compress under exact `KB`/`MB` targets; and apply 1-click Photo (`20–50 KB`), Signature (`10–20 KB`), and Thumb/Scan (`<100 KB`) presets.
- **Passport & ID Photo Maker (`/tools/passport-photo`)**: Toggle between **Single Photo** and **Print Sheet** modes; India Passport (`35×45 mm`), PAN, Aadhaar/Voter, US Visa (`2×2 in`), UK/EU Visa presets + custom `mm`/`cm`/`in`/`px`; solid/Red/Blue/Grey/White/Transparent backdrops; optional Name & Date strip; and `A4`, `4×6`, or `5×7` inch printable sheets (selectable counts `4/6/8/12/30`, cutting lines, PNG/JPG/PDF at 300 DPI).
- **Signature Enhancer & Transparent PNG (`/tools/signature-enhancer`)**: Adaptive paper shadow cleanup to pure white or transparent PNG, Black/Blue/Navy ink darkening, auto tight-crop, and target KB fitting.
- **Scan Cleanup & Perspective Crop (`/tools/scan-cleanup`)**: Interactive 4-corner perspective warp (homography deskew) with Crisp B&W, Magic Color, Clean Grayscale, and A4 PDF/JPG/PNG export.
- **Image Watermark & Blur / Redact (`/tools/image-watermark-blur`)**: Blur brush, pixelate box, and solid cover redaction for sensitive ID numbers, plus text/logo image watermarks.
- **Batch Image Converter (`/tools/image-converter`)**: Batch convert `JPG ↔ PNG ↔ WEBP` with transparency matte fill and single-ZIP download.

### PDF & Office Tools (iLovePDF + Document Suite)
- **Merge PDFs (`/tools/pdf-merge`)**: Combine and reorder PDFs with `pdf-lib`.
- **Split & Extract PDF (`/tools/pdf-split`)**: Visual page selection, custom ranges (`1-3, 5`), or burst to ZIP.
- **PDF Page Organizer (`/tools/pdf-organizer`)**: Drag-and-drop reorder, rotate, auto-detect & remove blank pages, add page borders, and add page numbers.
- **Compress PDF (`/tools/pdf-compress`)**: `Low / Recommended / High` presets, lossless vector-safe optimization, and best-effort `KB`/`MB` target auto-fit.
- **Rotate PDF (`/tools/pdf-rotate`)**: Rotate all or individual pages by 90° steps.
- **Watermark PDF (`/tools/pdf-watermark`)**: Centered, tiled, or corner text & logo stamps with live preview.
- **Images to PDF (`/tools/images-to-pdf`)**: Combine `JPG`, `PNG`, and `WEBP` images into A4, Letter, or Fit-to-Image PDFs.
- **PDF to PNG / JPG (`/tools/pdf-to-images`)**: Render PDF pages via `pdfjs-dist` at up to 300 DPI and export images or a ZIP.
- **PDF Overlay, Blur & Redact (`/tools/pdf-editor`)**: Add text overlays, highlights, freehand drawings, blur boxes, and solid redaction boxes with an optional **Flatten Pages (Redaction-Safe)** export mode.
- **PDF to Word (`/tools/pdf-to-word`)** & **Word to PDF (`/tools/word-to-pdf`)**: Bidirectional `.pdf ↔ .docx` conversion in-browser (`pdfjs-dist`, `docx`, OOXML parser + `jspdf`), with optional `/api/convert` fallback for legacy `.doc`.
- **PDF to PowerPoint (`/tools/pdf-to-powerpoint`)** & **PowerPoint to PDF (`/tools/powerpoint-to-pdf`)**: Bidirectional `.pdf ↔ .pptx` conversion in-browser (`pptxgenjs`, OOXML slide parser + `jspdf`), with optional `/api/convert` fallback for legacy `.ppt`.
- **Office & Text Converter (`/tools/office-converter`)**: 100% browser-side `TXT`, `Markdown`, and `CSV` to formatted PDF conversion, plus optional external LibreOffice worker integration (`CONVERTER_API_URL` / `NEXT_PUBLIC_CONVERTER_API_URL`).

## Local Development & Verification

```bash
npm install
npm run typecheck
npm run lint
npm run build
npm run dev
```

## Deploy to GitHub & Vercel

1. Push repository root to GitHub (`main` branch).
2. Import in Vercel with **Framework Preset**: `Next.js` and **Root Directory**: `./`.
3. *(Optional)* Configure `CONVERTER_API_URL` / `NEXT_PUBLIC_CONVERTER_API_URL` for legacy `.doc`/`.ppt`/`.xlsx` worker support.
4. Click **Deploy**.
