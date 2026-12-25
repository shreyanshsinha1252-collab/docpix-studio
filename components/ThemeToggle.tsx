"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "./ThemeProvider";

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function ThemeToggle() {
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center rounded-xl border border-studio-border bg-studio-bg p-0.5 shadow-sm"
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => setPreference(opt.value)}
            aria-label={`Use ${opt.label} theme`}
            aria-pressed={active}
            title={`${opt.label} mode`}
            className={[
              "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition",
              active
                ? "bg-studio-surface text-studio-ink shadow-sm"
                : "text-studio-muted hover:text-studio-ink",
            ].join(" ")}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
