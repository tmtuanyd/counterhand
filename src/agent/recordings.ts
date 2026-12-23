import { z } from "zod";
import recorded from "@/recordings/chats.json";
import { chatKey, SCRIPTS } from "./scripts";

const stepSchema = z.object({ tool: z.string(), input: z.record(z.string(), z.unknown()), output: z.unknown(), outcome: z.enum(["ok", "refused"]) });

export const recordingsSchema = z.object({
  model: z.string(),
  recordedOn: z.string(),
  chats: z.array(z.object({ script: z.string(), turns: z.array(z.object({ customer: z.string(), steps: z.array(stepSchema) })) })),
});
export type Recordings = z.infer<typeof recordingsSchema>;
export type RecordedTurn = Recordings["chats"][number]["turns"][number];

const recordings = recordingsSchema.parse(recorded);

const turns = new Map(
  recordings.chats.flatMap(({ script: id, turns }) => {
    const script = SCRIPTS.find((candidate) => candidate.id === id);
    return turns.map((turn, index) => [chatKey(script?.comment?.sku ?? null, turns.slice(0, index + 1).map(({ customer }) => customer)), turn] as const);
  }),
);

export function findRecording(openedFromSku: string | null, customerLines: readonly string[]): { turn: RecordedTurn; model: string } | null {
  const turn = turns.get(chatKey(openedFromSku, customerLines));
  return turn ? { turn, model: recordings.model } : null;
}
