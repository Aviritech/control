import "server-only";
import { Pool, type PoolClient } from "pg";

// One small pool per connection string, kept across hot reloads and warm
// serverless invocations.
const globalForPg = globalThis as unknown as { __pgPools?: Map<string, Pool> };
const pools = (globalForPg.__pgPools ??= new Map<string, Pool>());

function getPool(connectionString: string): Pool {
  let pool = pools.get(connectionString);
  if (!pool) {
    const sslDisabled = /sslmode=disable/i.test(connectionString);
    pool = new Pool({
      connectionString,
      max: 2,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      // Supabase's pooler presents a certificate signed by Supabase's own CA.
      // Set PG_SSL_CA to that CA (PEM) to verify it; otherwise the connection is
      // encrypted but the certificate is not verified.
      ssl: sslDisabled
        ? false
        : process.env.PG_SSL_CA
          ? { ca: process.env.PG_SSL_CA, rejectUnauthorized: true }
          : { rejectUnauthorized: false },
    });
    pool.on("error", () => {
      // Idle client errors (e.g. the server closed the connection) are recovered
      // on the next checkout; don't crash the process.
    });
    pools.set(connectionString, pool);
  }
  return pool;
}

export type PgQuery = {
  rows<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T>;
};

/**
 * Run queries inside a READ ONLY transaction that is always rolled back.
 * This is a second safety net on top of the read-only database role: even a
 * buggy query in this app cannot write to a project's database.
 */
export async function withPostgres<T>(
  connectionString: string,
  fn: (q: PgQuery) => Promise<T>,
): Promise<T> {
  const client: PoolClient = await getPool(connectionString).connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    await client.query("SET LOCAL statement_timeout = '15s'");
    const q: PgQuery = {
      async rows(sql, params) {
        const result = await client.query(sql, params as unknown[]);
        return result.rows;
      },
      async one(sql, params) {
        const result = await client.query(sql, params as unknown[]);
        return (result.rows[0] ?? {}) as never;
      },
    };
    return await fn(q);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
