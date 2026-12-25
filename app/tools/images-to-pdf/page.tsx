import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { ImagesToPdfTool } from "@/components/tools/ImagesToPdfTool";

export const metadata: Metadata = {
  title: "Images to PDF — DocPix Studio",
  description: "Combine JPG, PNG, and WEBP images into an A4, Letter, or fit-to-image PDF in your browser.",
};

export default function ImagesToPdfPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="Images to PDF"
      description="Combine and reorder JPG, PNG, or WEBP images into a printable PDF document."
    >
      <ImagesToPdfTool />
    </ToolPageShell>
  );
}
