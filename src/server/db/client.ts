import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { logError } from "../log";
import { connectionTo } from "./connection";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
/** Either works for reading and writing. Functions that need a transaction ask for one by type. */
export type Executor = Database | Transaction;

const globals = globalThis as { counterhandPool?: Pool };

function pool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. `npm run dev` starts a local database.");
  // Kept on the global object so that hot reloading does not open a new pool each time.
  if (!globals.counterhandPool) {
    globals.counterhandPool = new Pool({ ...connectionTo(url), max: 5, idleTimeoutMillis: 10_000 });
    // Hosted databases drop idle connections. The pool replaces them, but without a listener Node treats it as a crash.
    globals.counterhandPool.on("error", (error) => logError("database.connection_lost", error));
  }
  return globals.counterhandPool;
}

let database: Database | undefined;
export function db(): Database {
  database ??= drizzle(pool(), { schema });
  return database;
}

export async function closeDatabase(): Promise<void> {
  await globals.counterhandPool?.end();
  globals.counterhandPool = undefined;
  database = undefined;
}
