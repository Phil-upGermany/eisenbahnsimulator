/** Selbst zusammengestellte und gemerkte Züge. */
import { z } from "zod";
import type { Part } from "../data/formation";

export const OWN_TRAINS_VERSION = 1;
export const MAX_OWN_TRAINS = 30;
export const MAX_TRAIN_NAME = 40;

export interface OwnTrain {
  name: string;
  parts: Part[];
}

const id = z.string().min(1).max(100);
/** Teile eines Zuges, auch in Spielständen. */
export const partsSchema = z
  .array(
    z.union([
      z.strictObject({ trainId: id }),
      z.strictObject({ wagonId: id, count: z.number().int().min(1).max(200), loaded: z.boolean() }),
    ]),
  )
  .min(1)
  .max(100);

const stored = z.object({
  version: z.literal(OWN_TRAINS_VERSION),
  trains: z
    .array(z.object({ name: z.string().trim().min(1).max(MAX_TRAIN_NAME), parts: partsSchema }))
    .max(MAX_OWN_TRAINS),
});

export const toStoredTrains = (trains: OwnTrain[]) => ({ version: OWN_TRAINS_VERSION, trains });

export function parseOwnTrains(raw: unknown): OwnTrain[] {
  const parsed = stored.safeParse(raw);
  return parsed.success ? parsed.data.trains : [];
}
