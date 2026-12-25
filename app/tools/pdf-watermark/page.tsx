import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfWatermarkTool } from "@/components/tools/PdfWatermarkTool";

export const metadata: Metadata = {
  title: "Watermark PDF — DocPix Studio",
  description: "Stamp text or logo watermarks onto PDF pages in your browser with live preview.",
};

export default function PdfWatermarkPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="Watermark PDF"
      description="Overlay centered, tiled, or corner text and logo watermarks with live preview."
    >
      <PdfWatermarkTool />
    </ToolPageShell>
  );
}
