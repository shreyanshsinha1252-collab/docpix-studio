import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const source = resolve(
  process.cwd(),
  "node_modules",
  "pdfjs-dist",
  "build",
  "pdf.worker.min.mjs"
);
const target = resolve(process.cwd(), "public", "pdf.worker.min.mjs");

if (existsSync(source)) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  console.log("Copied pdf.worker.min.mjs to public/pdf.worker.min.mjs");
} else {
  console.warn("pdfjs-dist worker not found at", source);
}
