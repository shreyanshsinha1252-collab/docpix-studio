import type { Metadata } from "next";
import { ToolPageShell } from "@/components/ToolPageShell";
import { WordToPdfTool } from "@/components/tools/WordToPdfTool";

export const metadata: Metadata = {
  title: "Word to PDF (.docx / .doc) — DocPix Studio",
  description:
    "Convert Word .docx documents to selectable PDFs in your browser preserving headings, fonts, tables, and images.",
};

export default function WordToPdfPage() {
  return (
    <ToolPageShell
      suiteLabel="Document"
      title="Word to PDF (.docx / .doc)"
      description="Convert Word documents to selectable vector PDFs right in your browser, preserving headings, tables, fonts, and embedded images."
    >
      <WordToPdfTool />
    </ToolPageShell>
  );
}
