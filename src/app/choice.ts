import type { TractionFile, WagonFile } from "../data/schema";

export const WAGON_COUNTS = [0, 5, 10, 20, 30, 40];

export interface Choice {
  unit: TractionFile;
  wagon: WagonFile;
  count: number;
  loaded: boolean;
}

/** Liest die Zugauswahl aus der Adresse, z. B. ?zug=vectron-193&wagen=40 */
export function readChoice(
  params: URLSearchParams,
  units: TractionFile[],
  wagons: WagonFile[],
): Choice {
  const unit = units.find((u) => u.id === params.get("zug")) ?? units[0]!;
  const wanted = Number(params.get("wagen") ?? 0);
  // Wagen hängen nur an einer Lok, nicht an einem Triebzug.
  const count = unit.kind === "locomotive" && WAGON_COUNTS.includes(wanted) ? wanted : 0;
  return { unit, wagon: wagons[0]!, count, loaded: params.get("ladung") === "beladen" };
}
