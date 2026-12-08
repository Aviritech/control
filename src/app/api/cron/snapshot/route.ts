import { revalidateTag } from "next/cache";
import { fetchAllReports } from "@/lib/connectors";
import { saveSnapshots } from "@/lib/snapshots";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called once a day by Vercel Cron (see vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>"; anything else is rejected.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const reports = await fetchAllReports();
  const result = await saveSnapshots(reports);

  // The fresh numbers are already fetched; let the dashboard pick them up.
  revalidateTag("reports", "max");

  return Response.json(
    {
      day: new Date().toISOString().slice(0, 10),
      saved: result.saved,
      error: result.error,
      projects: reports.map((r) => ({ project: r.key, status: r.status, ms: r.durationMs, error: r.error })),
    },
    { status: result.error ? 500 : 200 },
  );
}
