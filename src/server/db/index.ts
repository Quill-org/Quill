import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function buildPoolConfig(connectionString: string): PoolConfig {
  let cleanConnectionString = connectionString;
  let ssl: PoolConfig["ssl"] = undefined;

  try {
    const parsed = new URL(connectionString);
    const hostname = parsed.hostname.toLowerCase();
    const isLocal =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      hostname === "::1";
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();

    if (sslMode === "disable") {
      ssl = false;
    } else if (!isLocal) {
      // Strip query sslmode so node-postgres respects explicit TLS config across
      // Supabase Supavisor poolers and standard PostgreSQL certificates cleanly.
      parsed.searchParams.delete("sslmode");
      cleanConnectionString = parsed.toString();
      ssl = { rejectUnauthorized: false };
    }
  } catch {
    // Pass raw connection string through to pg if URL parsing fails
  }

  return {
    connectionString: cleanConnectionString,
    ssl,
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  };
}

const globalForDb = globalThis as unknown as {
  __quillPgPool?: Pool;
  __quillDb?: NodePgDatabase<typeof schema>;
  __quillDbConnectionUrl?: string;
};

/**
 * Creates or reuses a Drizzle ORM client backed by standard `node-postgres` (`pg.Pool`),
 * compatible with Supabase PostgreSQL (Transaction Pooler, Session Pooler, Direct) and local Postgres.
 */
export function getDb(): NodePgDatabase<typeof schema> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local or configure environment variables."
    );
  }

  if (
    globalForDb.__quillDb &&
    globalForDb.__quillDbConnectionUrl === connectionString
  ) {
    return globalForDb.__quillDb;
  }

  const pool = new Pool(buildPoolConfig(connectionString));
  const db = drizzle(pool, { schema });

  globalForDb.__quillPgPool = pool;
  globalForDb.__quillDb = db;
  globalForDb.__quillDbConnectionUrl = connectionString;
  return db;
}

export async function checkDatabaseHealth(): Promise<void> {
  await getDb().execute(sql`SELECT 1`);
}

export type QuillDatabase = NodePgDatabase<typeof schema>;
