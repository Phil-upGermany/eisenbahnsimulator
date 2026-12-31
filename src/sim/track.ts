import type { GradeSection } from "./types";

/**
 * Wie `elevationAtM`, aber für viele Abfragen vorbereitet. Der Nullpunkt der Höhe ist der
 * Anfang des ersten Abschnitts; für Höhenunterschiede spielt das keine Rolle.
 */
export function createElevation(profile: GradeSection[]): (positionM: number) => number {
  const starts = profile.map((s) => s.startM);
  const heights = [0];
  for (let i = 1; i < profile.length; i++) {
    heights.push(
      heights[i - 1]! + ((starts[i]! - starts[i - 1]!) * profile[i - 1]!.gradePermille) / 1000,
    );
  }
  let i = 0;
  return (positionM) => {
    // Benachbarte Abfragen liegen meist im selben Abschnitt.
    while (i > 0 && positionM < starts[i]!) i--;
    while (i < starts.length - 1 && positionM >= starts[i + 1]!) i++;
    return heights[i]! + ((positionM - starts[i]!) * profile[i]!.gradePermille) / 1000;
  };
}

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
