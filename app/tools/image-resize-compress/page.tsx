import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { ResizeCompressTool } from "@/components/tools/ResizeCompressTool";

export const metadata: Metadata = {
  title: "Resize & Compress Image — DocPix Studio",
  description:
    "Resize images in px, cm, mm, or inch with DPI metadata, quality slider, target KB auto-fit, and JPG/PNG/WEBP output directly in your browser.",
};

export default function ImageResizeCompressPage() {
  return (
    <ToolPageShell
      suiteLabel="Pi7 Image"
      title="Resize & Compress Image"
      description="Exact px/cm/mm/inch sizing with print DPI metadata, live before/after file size, and auto-fit under target KB."
    >
      <ResizeCompressTool />
    </ToolPageShell>
  );
}
