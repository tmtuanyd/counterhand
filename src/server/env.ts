import "server-only";
import { z } from "zod";

const count = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const schema = z.object({
  META_APP_SECRET: optional,
  META_VERIFY_TOKEN: optional,
  /** With these, shops connect by signing in to Facebook. The two ids are configurations of Facebook Login for Business. */
  META_APP_ID: optional,
  META_WHATSAPP_CONFIG_ID: optional,
  META_PAGE_CONFIG_ID: optional,
  WHATSAPP_ACCESS_TOKEN: optional,
  META_PAGE_ACCESS_TOKEN: optional,
  ANTHROPIC_API_KEY: optional,
  /** Encrypts the tokens and keys that shops enter. 32 random bytes in base64: `openssl rand -base64 32`. */
  SECRETS_KEY: optional.transform((value, context) => {
    if (!value) return undefined;
    const bytes = Buffer.from(value, "base64");
    if (bytes.length !== 32) context.addIssue("SECRETS_KEY must be 32 bytes in base64.");
    return bytes;
  }),
  /** Whoever has it can open a shop at /open. Without it, nobody can. */
  SIGN_UP_CODE: optional,
  SHOP_LIMIT: count(50),
  /** n8n's webhook for our news, and the token it expects with it. */
  N8N_WEBHOOK_URL: optional,
  N8N_WEBHOOK_TOKEN: optional,
  /** What n8n sends when it calls us. */
  AUTOMATION_TOKEN: optional,
  /** The public address of this app. */
  APP_URL: optional,
  SUPABASE_URL: optional,
  /** Meant for browsers. It opens nothing here, because no table is readable with it. */
  SUPABASE_PUBLISHABLE_KEY: optional,
  /** Creates logins. Never leaves the server. */
  SUPABASE_SECRET_KEY: optional,
  WORKSPACES_PER_IP_HOUR: count(30),
  WORKSPACE_LIMIT: count(400),
  LIVE_RUNS_PER_WORKSPACE: count(30),
  LIVE_RUNS_PER_DAY: count(300),
});

export const env = schema.parse(process.env);

/**
 * Signs the webhooks of the demo's own phone when no Meta app is connected. It is public in the
 * source code, so it is only ever accepted for simulated accounts.
 */
export const SIMULATOR_SECRET = "counterhand-simulator";
