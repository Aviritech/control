import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";

/**
 * Emails allowed in, from SUPER_ADMIN_EMAILS (comma-separated).
 * An empty list lets nobody in: the app fails closed.
 */
function allowedEmails(): Set<string> {
  return new Set(
    (process.env.SUPER_ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAllowedEmail(email: string | null | undefined): boolean {
  return Boolean(email) && allowedEmails().has(email!.trim().toLowerCase());
}

export type Admin = { id: string; email: string };

/** The signed-in super admin, or null. Deduplicated per request. */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email || !isAllowedEmail(user.email)) return null;
  return { id: user.id, email: user.email };
});

/** Call before reading any project data. Redirects to /login otherwise. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/login");
  return admin;
}
