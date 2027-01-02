import { problemsOf, unitsOf, wagonsOf, type ResolvedPart } from "../data/formation";
import { buildTrainFrom } from "../data/toTrain";
import { canClimb, maxWagons, steepestPermille } from "../sim/climb";
import type { GradeSection } from "../sim/types";

/** Hinweis, wenn der Zug eine Steigung nicht schafft, samt Rat; sonst leer. */
export function climbWarning(parts: ResolvedPart[], grades: GradeSection[]): string {
  const steepest = steepestPermille(grades);
  if (canClimb(buildTrainFrom(parts), steepest)) return "";
  const sentences = [
    `Dieser Zug schafft die Steigung von ${String(steepest).replace(".", ",")} ‰ nicht.`,
  ];
  const unit = unitsOf(parts)[0]!;
  const wagons = wagonsOf(parts);
  if (unit.kind === "locomotive") {
    const pushed = [...parts, { unit }];
    if (problemsOf(pushed).length === 0 && canClimb(buildTrainFrom(pushed), steepest)) {
      sentences.push("Mit einer weiteren Lok hinten geht es.");
    }
    const [group] = wagons;
    if (group && wagons.length === 1) {
      const most = maxWagons(
        (count) => buildTrainFrom(parts.map((p) => (p === group ? { ...group, count } : p))),
        steepest,
      );
      const load = group.loaded ? group.wagon.loadedName : group.wagon.emptyName;
      const lead = sentences.length > 1 ? "Sonst sind" : "Möglich sind";
      if (most > 0) sentences.push(`${lead} höchstens etwa ${most} Wagen (${load}).`);
    }
  }
  return sentences.join(" ");
}
