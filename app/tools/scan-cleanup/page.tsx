import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { ScanCleanupTool } from "@/components/tools/ScanCleanupTool";

export const metadata: Metadata = {
  title: "Document Scan Cleanup & Perspective Crop — DocPix Studio",
  description:
    "Deskew crooked phone photos with 4-corner perspective crop and apply Crisp B&W or Magic Color scan cleanup in your browser.",
};

export default function ScanCleanupPage() {
  return (
    <ToolPageShell
      suiteLabel="Pi7 Image"
      title="Document Scan Cleanup & Perspective Crop"
      description="Straighten crooked document photos with 4-corner perspective warp and apply Crisp B&W or Magic Color scan filters."
    >
      <ScanCleanupTool />
    </ToolPageShell>
  );
}
