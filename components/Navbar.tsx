"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Layers, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

export function Navbar() {
  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <header className="sticky top-0 z-40 border-b border-studio-border bg-studio-surface/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 sm:gap-4">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-600 to-rose-600 text-white shadow-sm">
              <Layers className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-studio-ink">
                DocPix Studio
              </span>
              <span className="hidden text-[11px] font-medium text-studio-muted sm:block">
                Pi7 Image + iLovePDF Tools
              </span>
            </div>
          </Link>

          {!isHome && (
            <Link
              href="/"
              className="hidden items-center gap-1.5 rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-semibold text-studio-muted transition hover:border-slate-300 hover:bg-studio-surface hover:text-studio-ink dark:hover:border-slate-600 sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Tools
            </Link>
          )}
        </div>

        <nav className="flex items-center gap-2.5 sm:gap-3">
          <div
            className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 sm:inline-flex"
            title="All core tools run directly in your browser using Canvas, WebAssembly, pdf-lib, and pdf.js"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Files stay in your browser</span>
          </div>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
