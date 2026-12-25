import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfRotateTool } from "@/components/tools/PdfRotateTool";

export const metadata: Metadata = {
  title: "Rotate PDF Pages — DocPix Studio",
  description: "Rotate individual pages or entire PDF documents by 90°, 180°, or 270° in your browser.",
};

export default function PdfRotatePage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="Rotate PDF"
      description="Rotate all pages or individual pages by 90° steps with instant visual preview."
    >
      <PdfRotateTool />
    </ToolPageShell>
  );
}
