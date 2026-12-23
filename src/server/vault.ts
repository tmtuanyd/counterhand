import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { env } from "./env";
import { AppError } from "./errors";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function canKeepSecrets(): boolean {
  return env.SECRETS_KEY !== undefined;
}

function key(): Buffer {
  if (!env.SECRETS_KEY) throw new AppError("not_found", "This copy of Counterhand cannot store keys. Whoever runs it has to set SECRETS_KEY.");
  return env.SECRETS_KEY;
}

/**
 * Encrypts what a shop trusts us with, such as its access tokens. `owner` is checked again on opening,
 * so a value copied to another shop's row opens nothing.
 */
export function seal(value: string, owner: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

export function unseal(sealed: string, owner: string): string {
  const [version, data = ""] = sealed.split(".");
  if (version !== VERSION) throw new Error("Sealed by an unknown version");
  const bytes = Buffer.from(data, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
    .setAAD(Buffer.from(owner))
    .setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES), undefined, "utf8") + decipher.final("utf8");
}

const derive = (purpose: string) => createHmac("sha256", key()).update(purpose).digest();

/** The token a shop types into its Meta app. Derived, so there is nothing to store and nothing to lose. */
export const verifyTokenFor = (workspaceId: string) => derive(`verify:${workspaceId}`).toString("hex").slice(0, 32);

/** WhatsApp wants six digits when a number is registered, and the same ones every time after that. */
export const pinFor = (phoneNumberId: string) => String(derive(`pin:${phoneNumberId}`).readUInt32BE() % 1_000_000).padStart(6, "0");
