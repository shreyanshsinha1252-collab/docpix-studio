import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-studio-border bg-studio-surface">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-studio-muted sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            <strong className="font-semibold text-studio-ink">DocPix Studio</strong> — Zero server
            uploads for all core Image, PDF &amp; Office tools. Powered by Canvas, pdf-lib, pdf.js,
            jsPDF, docx, and pptxgenjs.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/tools/image-resize-compress" className="hover:text-studio-ink">
            Resize &amp; Compress
          </Link>
          <Link href="/tools/passport-photo" className="hover:text-studio-ink">
            Passport Photo
          </Link>
          <Link href="/tools/pdf-to-word" className="hover:text-studio-ink">
            PDF to Word
          </Link>
          <Link href="/tools/word-to-pdf" className="hover:text-studio-ink">
            Word to PDF
          </Link>
          <Link href="/tools/pdf-to-powerpoint" className="hover:text-studio-ink">
            PDF to PPTX
          </Link>
          <Link href="/tools/powerpoint-to-pdf" className="hover:text-studio-ink">
            PPTX to PDF
          </Link>
        </div>
      </div>
    </footer>
  );
}
