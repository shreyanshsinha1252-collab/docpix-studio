import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { PassportPhotoTool } from "@/components/tools/PassportPhotoTool";

export const metadata: Metadata = {
  title: "Passport & ID Photo Maker — DocPix Studio",
  description:
    "Create Indian passport, PAN card, and visa photos in your browser with AI background removal, offline fallback, and printable A4 or 4x6 PDF sheets.",
};

export default function PassportPhotoPage() {
  return (
    <ToolPageShell
      suiteLabel="Pi7 Image"
      title="Passport & ID Photo Maker"
      description="Crop to Indian Passport, PAN, Visa, or custom dimensions, remove background in-browser, and generate printable A4 or 4×6 sheets."
    >
      <PassportPhotoTool />
    </ToolPageShell>
  );
}
