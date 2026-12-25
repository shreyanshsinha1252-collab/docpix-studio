import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfEditorTool } from "@/components/tools/PdfEditorTool";

export const metadata: Metadata = {
  title: "PDF Overlay & Redact Editor — DocPix Studio",
  description:
    "Add text overlays, highlights, freehand drawings, and redaction-safe flattened cover boxes to PDFs directly in your browser.",
};

export default function PdfEditorPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="PDF Overlay & Redact"
      description="Place text overlays, highlights, drawings, and opaque redaction boxes with an optional page-flattening mode."
    >
      <PdfEditorTool />
    </ToolPageShell>
  );
}
