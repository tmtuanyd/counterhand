export interface RunStep {
  tool: string;
  input: Record<string, unknown>;
  output: unknown;
  /** `refused` means one of our own checks said no and the model had to try again. */
  outcome: "ok" | "refused";
}
