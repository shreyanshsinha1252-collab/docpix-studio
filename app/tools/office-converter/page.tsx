import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { OfficeConverterTool } from "@/components/tools/OfficeConverterTool";

export const metadata: Metadata = {
  title: "Office & Text Converter — DocPix Studio",
  description:
    "Convert TXT, Markdown, and CSV files to PDF client-side, or connect an optional external LibreOffice worker for DOCX/PPTX/XLSX.",
};

export default function OfficeConverterPage() {
  return (
    <ToolPageShell
      suiteLabel="Document"
      title="Office & Text Converter"
      privacyNote="TXT / MD / CSV run 100% locally in your browser"
      description="Convert plain text, Markdown, and CSV tables into clean PDFs locally, or connect an optional external LibreOffice worker for full Office formats."
    >
      <OfficeConverterTool />
    </ToolPageShell>
  );
}
