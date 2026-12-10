"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

export async function setTheme(t: Theme) {
  const theme: Theme = t === "command" ? "command" : "calm";
  (await cookies()).set(THEME_COOKIE, theme, {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    path: "/",
  });
  revalidatePath("/", "layout");
}
