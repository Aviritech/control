import "server-only";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";

const globalForMysql = globalThis as unknown as { __mysqlPools?: Map<string, Pool> };
const pools = (globalForMysql.__mysqlPools ??= new Map<string, Pool>());

function getPool(uri: string): Pool {
  let pool = pools.get(uri);
  if (!pool) {
    pool = mysql.createPool({
      uri,
      connectionLimit: 2,
      connectTimeout: 8_000,
      // The Spring backends connect with serverTimezone=UTC, so stored
      // timestamps are UTC. Read them back as UTC.
      timezone: "Z",
      dateStrings: true,
      supportBigNumbers: true,
      bigNumberStrings: true,
    });
    pools.set(uri, pool);
  }
  return pool;
}

export type MysqlQuery = {
  rows<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T>;
};

/** Run queries inside a READ ONLY transaction that is always rolled back. */
export async function withMysql<T>(uri: string, fn: (q: MysqlQuery) => Promise<T>): Promise<T> {
  const conn = await getPool(uri).getConnection();
  try {
    await conn.query("SET SESSION MAX_EXECUTION_TIME = 15000").catch(() => {
      // MariaDB doesn't support MAX_EXECUTION_TIME; the overall connector timeout still applies.
    });
    await conn.query("START TRANSACTION READ ONLY");
    const q: MysqlQuery = {
      async rows(sql, params) {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as never;
      },
      async one(sql, params) {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return (rows[0] ?? {}) as never;
      },
    };
    return await fn(q);
  } finally {
    await conn.query("ROLLBACK").catch(() => {});
    conn.release();
  }
}
