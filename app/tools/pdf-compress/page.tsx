import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PdfCompressTool } from "@/components/tools/PdfCompressTool";

export const metadata: Metadata = {
  title: "Compress PDF — DocPix Studio",
  description:
    "Compress PDF files directly in your browser using lossless object-stream optimization or adjustable DPI image compression.",
};

export default function PdfCompressPage() {
  return (
    <ToolPageShell
      suiteLabel="iLovePDF"
      title="Compress PDF"
      description="Shrink PDF file size in your browser with vector-safe lossless optimization or adjustable DPI recompression."
    >
      <PdfCompressTool />
    </ToolPageShell>
  );
}
