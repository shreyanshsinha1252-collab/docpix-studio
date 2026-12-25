import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfSplitTool } from "@/components/tools/PdfSplitTool";

export const metadata: Metadata = {
  title: "Split & Extract PDF Pages — DocPix Studio",
  description:
    "Split PDFs into individual pages or extract custom page ranges cleanly in your browser.",
};

export default function PdfSplitPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="Split & Extract PDF"
      description="Visually select pages, extract custom ranges like 1-3, 5, or split into individual PDFs in a ZIP archive."
    >
      <PdfSplitTool />
    </ToolPageShell>
  );
}
