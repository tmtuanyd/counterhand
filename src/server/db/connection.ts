import type { ClientConfig } from "pg";

/**
 * Hosted databases sign with their own root certificate. Without it, `pg` connects to them unencrypted and says nothing.
 * With it, the connection is encrypted and the server has to prove who it is.
 */
export function connectionTo(url: string): ClientConfig {
  const ca = process.env.DATABASE_CA;
  return { connectionString: url, connectionTimeoutMillis: 10_000, ...(ca ? { ssl: { ca } } : {}) };
}
