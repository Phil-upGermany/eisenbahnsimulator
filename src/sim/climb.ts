/** Schafft ein Zug die Steigung? Geprüft wird das Anfahren mitten darin. */
import { availableTractionN, GRAVITY_MPS2, runningResistanceN } from "./forces";
import type { GradeSection, Train } from "./types";

/** Reserve, damit der Zug nicht nur gerade so steht, sondern auch anfährt. */
const MARGIN = 1.05;

export const steepestPermille = (profile: GradeSection[]) =>
  Math.max(0, ...profile.map((s) => s.gradePermille));

export function canClimb(train: Train, gradePermille: number): boolean {
  const massKg = train.vehicles.reduce((sum, v) => sum + v.massKg, 0);
  const needed =
    (massKg * GRAVITY_MPS2 * gradePermille) / 1000 + runningResistanceN(train, 0);
  return availableTractionN(train.traction, 0) >= needed * MARGIN;
}

/** Größte Wagenzahl, mit der `build` noch die Steigung schafft. */
export function maxWagons(build: (count: number) => Train, gradePermille: number): number {
  let count = 0;
  while (count < 200 && canClimb(build(count + 1), gradePermille)) count++;
  return count;
}
