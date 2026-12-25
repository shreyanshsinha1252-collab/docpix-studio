import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfToImagesTool } from "@/components/tools/PdfToImagesTool";

export const metadata: Metadata = {
  title: "PDF to PNG / JPG — DocPix Studio",
  description: "Preview PDF pages and export high-resolution PNG or JPG images directly in your browser.",
};

export default function PdfToImagesPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="PDF to PNG / JPG"
      description="Render PDF pages in the browser at up to 300 DPI and export individual images or a ZIP archive."
    >
      <PdfToImagesTool />
    </ToolPageShell>
  );
}
