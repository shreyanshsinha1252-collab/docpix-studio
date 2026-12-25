import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PptxToPdfTool } from "@/components/tools/PptxToPdfTool";

export const metadata: Metadata = {
  title: "PowerPoint to PDF (.pptx / .ppt) — DocPix Studio",
  description:
    "Convert PowerPoint .pptx decks into vector PDF slides directly in your browser preserving slide dimensions, shapes, tables, and images.",
};

export default function PowerpointToPdfPage() {
  return (
    <ToolPageShell
      suiteLabel="Document"
      title="PowerPoint to PDF (.pptx / .ppt)"
      description="Convert PowerPoint presentations into vector PDF slides in your browser, preserving slide layouts, tables, shapes, and media."
    >
      <PptxToPdfTool />
    </ToolPageShell>
  );
}
