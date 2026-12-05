import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * Creates a Drizzle ORM client over Neon's stateless HTTP driver (`neon-http`),
 * suited for Vercel serverless functions without persistent TCP socket leaks.
 *
 * Note: `neon-http` does not support interactive `db.transaction()` callbacks;
 * multi-statement atomic writes must use `db.batch([...])` (single HTTP
 * round-trip SQL transaction).
 */
function createDb() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local or configure environment variables."
    );
  }
  const client = neon(connectionString);
  return drizzle(client, { schema });
}

let _db: ReturnType<typeof createDb> | null = null;

export function getDb() {
  if (!_db) {
    _db = createDb();
  }
  return _db;
}

export async function checkDatabaseHealth(): Promise<void> {
  await getDb().execute(sql`SELECT 1`);
}

export type QuillDatabase = ReturnType<typeof getDb>;
