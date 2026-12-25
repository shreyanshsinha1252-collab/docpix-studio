import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { SignatureEnhancerTool } from "@/components/tools/SignatureEnhancerTool";

export const metadata: Metadata = {
  title: "Signature Enhancer & Transparent PNG — DocPix Studio",
  description:
    "Clean shadowed paper backgrounds from signature photos, darken ink to black or blue, auto-crop tightly, and export transparent PNG or compressed JPG under target KB.",
};

export default function SignatureEnhancerPage() {
  return (
    <ToolPageShell
      suiteLabel="Pi7 Image"
      title="Signature Enhancer & Transparent PNG"
      description="Clean shadowed paper backgrounds from phone signature photos, darken ink, tight-crop, and export transparent PNG or exam-sized JPG."
    >
      <SignatureEnhancerTool />
    </ToolPageShell>
  );
}
