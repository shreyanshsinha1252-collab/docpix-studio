import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfMergeTool } from "@/components/tools/PdfMergeTool";

export const metadata: Metadata = {
  title: "Merge PDFs — DocPix Studio",
  description: "Combine and reorder multiple PDF documents into one clean PDF file in your browser.",
};

export default function PdfMergePage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="Merge PDFs"
      description="Combine multiple PDF documents, rearrange file order, and export one merged PDF directly in your browser."
    >
      <PdfMergeTool />
    </ToolPageShell>
  );
}
