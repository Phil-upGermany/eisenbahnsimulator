import type { TractionFile, WagonFile } from "../data/schema";

export interface Choice {
  unit: TractionFile;
  wagon: WagonFile;
  count: number;
  loaded: boolean;
}

/** Trennt Lok und Wagenart, z. B. ?zug=vectron-193:sgns-60 */
const SEPARATOR = ":";

export interface TrainOption {
  value: string;
  label: string;
  unit: TractionFile;
  /** `null`: ein Triebzug, der keine Wagen zieht. */
  wagon: WagonFile | null;
}

/** Alle wählbaren Züge: jeder Triebzug und jede Lok mit jeder Wagenart. */
export function trainOptions(units: TractionFile[], wagons: WagonFile[]): TrainOption[] {
  return units.flatMap((unit): TrainOption[] =>
    unit.kind === "multipleUnit"
      ? [{ value: unit.id, label: unit.name, unit, wagon: null }]
      : wagons.map((wagon, i) => ({
          // Die erste Wagenart braucht keinen Zusatz; so gelten ältere Einstellungen weiter.
          value: i === 0 ? unit.id : unit.id + SEPARATOR + wagon.id,
          label: `${wagon.trainName} mit ${unit.name}`,
          unit,
          wagon,
        })),
  );
}

/** Wert der Zugauswahl, der zu einer Wahl gehört. */
export const trainValue = (
  { unit, wagon }: Pick<Choice, "unit" | "wagon">,
  options: TrainOption[],
) => options.find((o) => o.unit === unit && (o.wagon === null || o.wagon === wagon))!.value;

/** Kurzer Name eines zusammengestellten Zuges, z. B. „Kohlezug mit Vectron, 20 Wagen“. */
export const trainLabel = ({ unit, wagon, count }: Choice) =>
  unit.kind === "multipleUnit" ? unit.name : `${wagon.trainName} mit ${unit.name}, ${count} Wagen`;

/** Wählbare Wagenzahl, die dem Wunsch entspricht, sonst die übliche. */
export const wagonCount = (wagon: WagonFile, wanted: number) =>
  wagon.counts.includes(wanted) ? wanted : wagon.usualCount;

/** Liest die Zugauswahl aus der Adresse, z. B. ?zug=vectron-193&wagen=40 */
export function readChoice(
  params: URLSearchParams,
  units: TractionFile[],
  wagons: WagonFile[],
): Choice {
  const options = trainOptions(units, wagons);
  const { unit, wagon } = options.find((o) => o.value === params.get("zug")) ?? options[0]!;
  return {
    unit,
    wagon: wagon ?? wagons[0]!,
    // Wagen hängen nur an einer Lok, nicht an einem Triebzug.
    count: wagon ? wagonCount(wagon, Number(params.get("wagen") ?? 0)) : 0,
    loaded: params.get("ladung") === "beladen",
  };
}
