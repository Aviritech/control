import { cookies } from "next/headers";

export type Theme = "calm" | "command";

export const THEME_COOKIE = "theme";

/** Reads the theme cookie in a server component; anything unrecognised is "calm". */
export async function getTheme(): Promise<Theme> {
  const value = (await cookies()).get(THEME_COOKIE)?.value;
  return value === "command" ? "command" : "calm";
}
