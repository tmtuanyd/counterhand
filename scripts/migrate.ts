import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { fileURLToPath } from "node:url";
import { connectionTo } from "../src/server/db/connection";

export async function runMigrations(databaseUrl: string): Promise<void> {
  const client = new Client(connectionTo(databaseUrl));
  await client.connect();
  try {
    // Two deployments can start at once. The lock makes the second wait and find nothing to do. It belongs to a
    // transaction, because behind a transaction pooler a session's lock can outlive the client that took it.
    // Drizzle's own BEGIN changes nothing inside this one, and its COMMIT ends it and frees the lock.
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(720408)");
    await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to the database to migrate.");
  await runMigrations(url);
  console.log("Migrations applied.");
}
