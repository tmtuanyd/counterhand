type Fields = Record<string, string | number | boolean | null | undefined>;

/** One JSON object per line. Never pass message texts, names or phone numbers. */
export function log(level: "info" | "error", event: string, fields: Fields = {}): void {
  console[level](JSON.stringify({ level, event, at: new Date().toISOString(), ...fields }));
}

export function logError(event: string, error: unknown, fields: Fields = {}): void {
  log("error", event, { ...fields, error: error instanceof Error ? `${error.name}: ${error.message}` : "unknown" });
}
