import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfToPptxTool } from "@/components/tools/PdfToPptxTool";

export const metadata: Metadata = {
  title: "PDF to PowerPoint (.pptx) — DocPix Studio",
  description:
    "Convert PDF pages into PowerPoint (.pptx) decks directly in your browser with editable text boxes, tables, or crisp slide visuals.",
};

export default function PdfToPowerpointPage() {
  return (
    <ToolPageShell
      suiteLabel="Document"
      title="PDF to PowerPoint (.pptx)"
      description="Turn PDF pages into PowerPoint presentations matching exact page proportions, with visual or editable slide modes."
    >
      <PdfToPptxTool />
    </ToolPageShell>
  );
}
