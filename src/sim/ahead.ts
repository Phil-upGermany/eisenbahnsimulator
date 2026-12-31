/** Was vor dem Zug liegt – für die Streckenleiste. */
import { gradePermilleAt } from "./forces";
import type { Signal, SignalState } from "./signals";
import type { GradeSection } from "./types";

export interface LineData {
  grades: GradeSection[];
  speedLimits: { startM: number; speedKmh: number }[];
  stations: { name: string; positionM: number }[];
}

/** "unknown": Das Vorsignal ist noch nicht erreicht. */
export type Aspect = "stop" | "go" | "unknown";

export interface AheadItem {
  kind: "station" | "limit" | "grade" | "signal" | "turn";
  aspect?: Aspect;
  distanceM: number;
  label: string;
}

/** Höchstgeschwindigkeit an einer Stelle. */
export function speedLimitAt(limits: LineData["speedLimits"], positionM: number): number | null {
  let limit: number | null = limits[0]?.speedKmh ?? null;
  for (const section of limits) {
    if (section.startM > positionM) break;
    limit = section.speedKmh;
  }
  return limit;
}

/** Signale in Fahrtrichtung vorwärts, das nächste zuerst. */
export function signalsAhead(signals: Signal[], states: SignalState[], frontM: number): AheadItem[] {
  return signals
    .map((signal, i): AheadItem => {
      const known = signal.distantPositionM === null || frontM >= signal.distantPositionM;
      const aspect: Aspect = !known ? "unknown" : states[i]!.stop ? "stop" : "go";
      return { kind: "signal", aspect, distanceM: signal.positionM - frontM, label: signal.name };
    })
    .filter((item) => item.distanceM > 0)
    .sort((a, b) => a.distanceM - b.distanceM);
}

/** Alles innerhalb von `rangeM` in Blickrichtung, das nächste zuerst. */
export function itemsAhead(
  line: LineData,
  frontM: number,
  direction: 1 | -1,
  rangeM: number,
): AheadItem[] {
  const items: AheadItem[] = [];
  const add = (kind: AheadItem["kind"], positionM: number, label: string) => {
    const distanceM = (positionM - frontM) * direction;
    if (distanceM > 0 && distanceM <= rangeM) items.push({ kind, distanceM, label });
  };

  for (const station of line.stations) add("station", station.positionM, station.name);
  for (const { startM } of line.speedLimits) {
    const before = speedLimitAt(line.speedLimits, startM - direction);
    const after = speedLimitAt(line.speedLimits, startM + direction);
    if (before !== after) add("limit", startM, `${after}`);
  }
  for (const { startM } of line.grades) {
    const before = gradePermilleAt(line.grades, startM - direction);
    const after = gradePermilleAt(line.grades, startM + direction);
    if (before === after) continue;
    // Rückwärts wird aus bergauf bergab.
    const grade = after * direction;
    const label = grade === 0 ? "eben" : `${grade > 0 ? "↗" : "↘"} ${String(Math.abs(grade)).replace(".", ",")} ‰`;
    add("grade", startM, label);
  }
  return items.sort((a, b) => a.distanceM - b.distanceM);
}
