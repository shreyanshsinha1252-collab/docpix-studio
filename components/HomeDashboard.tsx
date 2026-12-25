"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Cpu, Lock, Search, Sparkles, X } from "lucide-react";
import { TOOLS_CATALOG, type ToolCategory } from "@/lib/tools-catalog";
import { ToolIcon } from "./ToolIcon";

type TabValue = "all" | ToolCategory;

const TABS: { value: TabValue; label: string; count: number }[] = [
  { value: "all", label: "All", count: TOOLS_CATALOG.length },
  {
    value: "image",
    label: "Image Tools / Pi7",
    count: TOOLS_CATALOG.filter((t) => t.category === "image").length,
  },
  {
    value: "pdf",
    label: "PDF & Document Tools",
    count: TOOLS_CATALOG.filter((t) => t.category === "pdf").length,
  },
];

export function HomeDashboard() {
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<TabValue>("all");

  const filteredTools = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return TOOLS_CATALOG.filter((tool) => {
      if (activeTab !== "all" && tool.category !== activeTab) return false;
      if (!normalized) return true;
      return (
        tool.title.toLowerCase().includes(normalized) ||
        tool.subtitle.toLowerCase().includes(normalized) ||
        tool.description.toLowerCase().includes(normalized) ||
        tool.suiteLabel.toLowerCase().includes(normalized) ||
        tool.keywords.some((kw) => kw.toLowerCase().includes(normalized))
      );
    });
  }, [activeTab, query]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-studio-border bg-studio-surface p-6 shadow-card sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-indigo-100/50 blur-3xl dark:bg-indigo-900/20" />
        <div className="pointer-events-none absolute -bottom-24 right-24 h-72 w-72 rounded-full bg-rose-100/40 blur-3xl dark:bg-rose-900/20" />

        <div className="relative max-w-3xl">
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Files stay in your browser
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300">
              <Cpu className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Free • No account • Zero server uploads
            </span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-studio-ink sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
            Fast, private image, PDF &amp; Office tools — right inside your browser.
          </h1>
          <p className="mt-3 text-base text-studio-muted sm:text-lg">
            Combines Pi7-style precision resizing, passport photo sheets, and background removal
            with iLovePDF-style merge, split, compress, rotate, watermark, overlay editing, and
            bidirectional Word / PowerPoint conversion.
          </p>

          {/* Search + Tabs */}
          <div className="mt-7 flex flex-col gap-4">
            <div className="relative max-w-xl">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-studio-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tools (e.g. passport, word, pptx, merge, watermark, 4x6)..."
                aria-label="Search tools"
                className="w-full rounded-xl border border-studio-border bg-studio-bg py-3 pl-10 pr-10 text-sm text-studio-ink placeholder:text-studio-muted focus:border-indigo-500 focus:bg-studio-surface focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Tool categories">
              {TABS.map((tab) => {
                const selected = activeTab === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.value)}
                    className={[
                      "inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition",
                      selected
                        ? "border-studio-ink bg-studio-ink text-studio-bg shadow-sm"
                        : "border-studio-border bg-studio-surface text-studio-muted hover:border-slate-300 hover:text-studio-ink dark:hover:border-slate-600",
                    ].join(" ")}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={[
                        "rounded-full px-2 py-0.5 text-[11px] font-bold",
                        selected
                          ? "bg-studio-bg/20 text-studio-bg"
                          : "bg-studio-bg text-studio-muted",
                      ].join(" ")}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Tool Grid */}
      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-studio-muted">
            {activeTab === "all"
              ? "All Studio Tools"
              : activeTab === "image"
                ? "Image Tools (Pi7 Suite)"
                : "PDF & Document Tools (iLovePDF + Office Suite)"}
            <span className="ml-2 font-mono text-xs lowercase text-studio-muted">
              ({filteredTools.length} shown)
            </span>
          </h2>
        </div>

        {filteredTools.length === 0 ? (
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-10 text-center shadow-card">
            <Sparkles className="mx-auto mb-3 h-8 w-8 text-studio-muted" />
            <p className="text-base font-semibold text-studio-ink">
              No tools matched &ldquo;{query}&rdquo;
            </p>
            <p className="mt-1 text-sm text-studio-muted">
              Try searching for passport, word, powerpoint, compress, merge, or watermark.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveTab("all");
              }}
              className="mt-4 inline-flex items-center rounded-xl bg-studio-ink px-4 py-2 text-sm font-semibold text-studio-bg hover:opacity-90"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTools.map((tool) => (
              <Link
                key={tool.id}
                href={tool.href}
                className="group flex flex-col justify-between rounded-2xl border border-studio-border bg-studio-surface p-5 shadow-card transition duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-elevated focus:outline-none focus:ring-2 focus:ring-indigo-500/40 dark:hover:border-slate-600"
              >
                <div>
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border ${tool.accentBg} ${tool.accentText} ${tool.accentBorder}`}
                    >
                      <ToolIcon name={tool.icon} className="h-5 w-5" />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <span
                        className={[
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          tool.category === "image"
                            ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                            : tool.suiteLabel === "Document"
                              ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
                        ].join(" ")}
                      >
                        {tool.suiteLabel}
                      </span>
                      <span
                        className={[
                          "rounded-full px-2 py-0.5 text-[11px] font-medium",
                          tool.clientMode === "100% Browser"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
                        ].join(" ")}
                      >
                        {tool.clientMode}
                      </span>
                    </div>
                  </div>

                  <h3 className="text-base font-bold text-studio-ink group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                    {tool.title}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-studio-muted">{tool.subtitle}</p>
                  <p className="mt-2.5 text-sm leading-relaxed text-studio-muted">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-studio-border pt-3 text-xs font-semibold text-studio-ink">
                  <span>Open tool</span>
                  <ArrowRight className="h-4 w-4 text-studio-muted transition group-hover:translate-x-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
