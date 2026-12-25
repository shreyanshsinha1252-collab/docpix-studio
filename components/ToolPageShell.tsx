import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";

interface ToolPageShellProps {
  title: string;
  description: string;
  suiteLabel: string;
  privacyNote?: string;
  children: React.ReactNode;
}

export function ToolPageShell({
  title,
  description,
  suiteLabel,
  privacyNote = "Processed locally in your browser — nothing is uploaded",
  children,
}: ToolPageShellProps) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-4 border-b border-studio-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-studio-muted">
            <Link href="/" className="hover:text-studio-ink">
              Tools
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span>{suiteLabel}</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-semibold text-studio-ink">{title}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-studio-ink sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-studio-muted">{description}</p>
        </div>

        <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 sm:self-auto">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>{privacyNote}</span>
        </div>
      </div>

      {children}
    </div>
  );
}
