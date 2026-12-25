import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfOrganizerTool } from "@/components/tools/PdfOrganizerTool";

export const metadata: Metadata = {
  title: "PDF Page Organizer — DocPix Studio",
  description:
    "Reorder, rotate, delete blank pages, and add page borders or page numbers to PDFs directly in your browser.",
};

export default function PdfOrganizerPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="PDF Page Organizer"
      description="Reorder pages via drag-and-drop, rotate, detect & remove blank pages, and add clean borders or page numbers."
    >
      <PdfOrganizerTool />
    </ToolPageShell>
  );
}
