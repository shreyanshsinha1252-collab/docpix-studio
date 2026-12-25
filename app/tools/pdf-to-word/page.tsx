import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfToWordTool } from "@/components/tools/PdfToWordTool";

export const metadata: Metadata = {
  title: "PDF to Word (.docx) — DocPix Studio",
  description:
    "Convert PDF documents into editable Word (.docx) files directly in your browser, preserving headings, bold/italic styles, and tables.",
};

export default function PdfToWordPage() {
  return (
    <ToolPageShell
      suiteLabel="Document"
      title="PDF to Word (.docx)"
      description="Convert PDF files into editable Word (.docx) documents with headings and tables, or exact visual page snapshots."
    >
      <PdfToWordTool />
    </ToolPageShell>
  );
}
