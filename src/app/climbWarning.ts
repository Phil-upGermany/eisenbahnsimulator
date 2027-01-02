import type { TractionFile, WagonFile } from "../data/schema";
import { buildTrain } from "../data/toTrain";
import { canClimb, maxWagons, steepestPermille } from "../sim/climb";
import type { GradeSection } from "../sim/types";

/** Hinweis, wenn der Zug eine Steigung nicht schafft; sonst leer. */
export function climbWarning(
  unit: TractionFile,
  wagon: WagonFile | null,
  count: number,
  loaded: boolean,
  grades: GradeSection[],
): string {
  const steepest = steepestPermille(grades);
  const build = (n: number) =>
    wagon ? buildTrain(unit, { wagon, count: n, loaded }) : buildTrain(unit);
  if (canClimb(build(count), steepest)) return "";
  const most = wagon ? maxWagons(build, steepest) : 0;
  const load = loaded ? wagon?.loadedName : wagon?.emptyName;
  const advice = most > 0 ? ` Möglich sind etwa ${most} Wagen (${load}).` : "";
  return `Dieser Zug schafft die Steigung von ${String(steepest).replace(".", ",")} ‰ nicht.${advice}`;
}
