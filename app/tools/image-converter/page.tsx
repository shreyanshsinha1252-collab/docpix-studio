import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { ImageConverterTool } from "@/components/tools/ImageConverterTool";

export const metadata: Metadata = {
  title: "Image Format Converter — DocPix Studio",
  description:
    "Batch convert JPG, PNG, and WEBP images directly in your browser with transparency matte options and ZIP download.",
};

export default function ImageConverterPage() {
  return (
    <ToolPageShell
      suiteLabel="Pi7 Image"
      title="Image Format Converter"
      description="Convert single or multiple images between JPG, PNG, and WEBP right inside your browser."
    >
      <ImageConverterTool />
    </ToolPageShell>
  );
}
