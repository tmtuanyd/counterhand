import { createHmac, timingSafeEqual } from "node:crypto";

const PREFIX = "sha256=";

/** Signs the exact bytes. Parsing the body first and writing it again would change them. */
export function sign(rawBody: string, appSecret: string): string {
  return PREFIX + createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
}

export function isSignedByMeta(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith(PREFIX)) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(sign(rawBody, appSecret));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
