"use client";

import { useFormStatus } from "react-dom";
import { refreshReports } from "@/app/(dashboard)/actions";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-2 disabled:opacity-60"
    >
      {pending ? "Refreshing…" : label}
    </button>
  );
}

export function RefreshButton({ project, label = "Refresh" }: { project?: string; label?: string }) {
  return (
    <form action={refreshReports}>
      {project && <input type="hidden" name="project" value={project} />}
      <Submit label={label} />
    </form>
  );
}
