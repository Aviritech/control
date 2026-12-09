import "server-only";

// HRMS and Inventory keep MySQL on a shared host that blocks remote connections, so
// aviri-control reads them through a stats endpoint on each Spring backend instead
// (ControlStatsController). The endpoint runs a fixed set of read-only queries and
// returns the raw rows; the connectors do the formatting.

type Row = Record<string, unknown>;

/** Raw result of a stats endpoint: each key is one query, a single row or a list of rows. */
export type StatsPayload = Record<string, Row | Row[] | string>;

const TIMEOUT_MS = 20_000;

/** GET a backend's stats endpoint with its shared secret. */
export async function fetchStats(url: string, tokenEnvVar: string): Promise<StatsPayload> {
  const token = process.env[tokenEnvVar];
  if (!token) throw new Error(`${tokenEnvVar} is not set`);

  const res = await fetch(url, {
    headers: { "X-Control-Token": token, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (res.status === 401) throw new Error(`HTTP 401: the backend rejected ${tokenEnvVar}`);
  if (res.status === 404) {
    throw new Error("HTTP 404: the stats endpoint isn't deployed, or aviri.control.token isn't set on the backend");
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} from the stats endpoint`);

  return (await res.json()) as StatsPayload;
}

/** One single-row result (e.g. a `select count(*) ...`). */
export function one(payload: StatsPayload, key: string): Row {
  const value = payload[key];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Stats response is missing "${key}"`);
  }
  return value;
}

/** One multi-row result (e.g. a `group by`). */
export function rows<T = Row>(payload: StatsPayload, key: string): T[] {
  const value = payload[key];
  if (!Array.isArray(value)) throw new Error(`Stats response is missing "${key}"`);
  return value as T[];
}
