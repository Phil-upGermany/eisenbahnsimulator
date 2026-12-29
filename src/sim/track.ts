import type { GradeSection } from "./types";

/** Höhe des Gleises über dem Punkt 0 der Strecke. */
export function elevationAtM(profile: GradeSection[], positionM: number): number {
  const from = Math.min(0, positionM);
  const to = Math.max(0, positionM);
  let riseM = 0;
  profile.forEach((section, i) => {
    const start = i === 0 ? -Infinity : section.startM;
    const end = profile[i + 1]?.startM ?? Infinity;
    const overlapM = Math.min(to, end) - Math.max(from, start);
    if (overlapM > 0) riseM += (overlapM * section.gradePermille) / 1000;
  });
  return positionM < 0 ? -riseM : riseM;
}
