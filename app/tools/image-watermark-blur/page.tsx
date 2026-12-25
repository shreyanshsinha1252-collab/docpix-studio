import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { ImageWatermarkBlurTool } from "@/components/tools/ImageWatermarkBlurTool";

export const metadata: Metadata = {
  title: "Image Watermark & Blur / Redact — DocPix Studio",
  description:
    "Blur or pixelate Aadhaar/phone numbers on ID photos and documents, and stamp custom text or logo watermarks in your browser.",
};

export default function ImageWatermarkBlurPage() {
  return (
    <ToolPageShell
      suiteLabel="Pi7 Image"
      title="Image Watermark & Blur / Redact"
      description="Blur or pixelate sensitive ID numbers before sharing and apply tiled, centered, or corner text/logo watermarks."
    >
      <ImageWatermarkBlurTool />
    </ToolPageShell>
  );
}
