"use client";

import { useTransition } from "react";
import { setTheme } from "@/app/(dashboard)/theme-actions";
import type { Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "calm", label: "Calm" },
  { value: "command", label: "Command" },
];

export function ThemeSwitch({ current }: { current: Theme }) {
  const [pending, start] = useTransition();
  return (
    <div className="px-2.5" role="group" aria-label="Theme">
      <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-text-3">Theme</div>
      <div className="flex rounded-md border border-border bg-surface-2 p-0.5 text-xs">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={pending}
            aria-pressed={current === o.value}
            onClick={() => start(() => setTheme(o.value))}
            className={`flex-1 rounded px-2 py-1 font-medium ${
              current === o.value ? "bg-surface text-text shadow-sm" : "text-text-3 hover:text-text-2"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
