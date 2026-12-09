// Registry of every project aviri-control reports on. The order here is also the
// fixed colour order (series-1..6 in globals.css), so a project keeps its colour
// on every chart even when another project is unconfigured or erroring.

export const PROJECTS = [
  {
    key: "artisan-hub",
    name: "Artisan Hub",
    description: "Marketplace connecting customers with local artisans",
    envVar: "ARTISAN_HUB_DATABASE_URL",
    database: "Postgres (Supabase)",
  },
  {
    key: "aviri-team",
    name: "Aviri Team",
    description: "Tasks, focus streaks and accountability rooms",
    envVar: "AVIRI_TEAM_MONGODB_URL",
    database: "MongoDB",
  },
  {
    key: "est",
    name: "EST Estates",
    description: "Estate access control, bills and community",
    envVar: "EST_DATABASE_URL",
    database: "Postgres (Supabase)",
  },
  {
    key: "hrms",
    name: "HRMS",
    description: "Multi-organisation HR, payroll and leave",
    envVar: "HRMS_STATS_URL",
    database: "MySQL (via backend API)",
  },
  {
    key: "inventory",
    name: "Inventory",
    description: "Shop inventory, sales and hospitality",
    envVar: "INVENTORY_STATS_URL",
    database: "MySQL (via backend API)",
  },
  {
    key: "proptech",
    name: "PropTech",
    description: "Smart Property listings, leases and payments",
    envVar: "PROPTECH_DATABASE_URL",
    database: "Postgres (Supabase)",
  },
] as const;

export type ProjectMeta = (typeof PROJECTS)[number];
export type ProjectKey = ProjectMeta["key"];

export function getProject(key: string): ProjectMeta | undefined {
  return PROJECTS.find((p) => p.key === key);
}

export function projectIndex(key: ProjectKey): number {
  return PROJECTS.findIndex((p) => p.key === key);
}

/** CSS variable holding this project's fixed series colour. */
export function projectColor(key: ProjectKey): string {
  return `var(--series-${projectIndex(key) + 1})`;
}
