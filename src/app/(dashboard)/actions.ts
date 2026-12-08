"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { reportTag } from "@/lib/data";
import { getProject } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

/** Drop cached numbers so the next render queries the database(s) again. */
export async function refreshReports(formData: FormData) {
  await requireAdmin();
  const key = String(formData.get("project") ?? "");
  const project = getProject(key);
  // expire: 0 = don't serve the stale numbers; the next render waits for fresh ones.
  revalidateTag(project ? reportTag(project.key) : "reports", { expire: 0 });
  revalidatePath("/", "layout");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
