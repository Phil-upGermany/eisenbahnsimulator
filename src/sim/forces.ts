import type { GradeSection, Traction, Train } from "./types";

export const GRAVITY_MPS2 = 9.81;

/**
 * Haftwert Rad–Schiene bei trockener Schiene nach Curtius-Kniffler.
 * Lehrbuchformel, hier noch nicht an einer Quelle nachgeprüft.
 */
export function adhesionCoefficient(speedMps: number): number {
  const speedKmh = Math.abs(speedMps) * 3.6;
  return 7.5 / (speedKmh + 44) + 0.161;
}

/** Größte Zugkraft: begrenzt durch Antrieb, Leistung und Haftung. */
/** So weit unter der Höchstgeschwindigkeit wird die Zugkraft sanft zurückgenommen. */
const LIMITER_BAND_MPS = 0.5;

export function availableTractionN(traction: Traction, speedMps: number): number {
  const speed = Math.abs(speedMps);
  // Sanft statt an/aus, sonst flackern Kraft und Leistung an der Höchstgeschwindigkeit.
  const headroom = (traction.maxSpeedMps - speedMps) / LIMITER_BAND_MPS;
  if (headroom <= 0) return 0;
  return Math.min(headroom, 1) * Math.min(
    traction.startingForceN,
    traction.maxPowerW / Math.max(speed, 0.1),
    adhesionCoefficient(speed) * traction.drivenMassKg * GRAVITY_MPS2,
  );
}

/** Roll- und Luftwiderstand; wirkt immer gegen die Bewegung (Betrag). */
export function runningResistanceN(train: Train, speedMps: number): number {
  return train.vehicles.reduce(
    (sum, v) =>
      sum + v.rollingCoefficient * v.massKg * GRAVITY_MPS2 + v.airDragNPerMps2 * speedMps ** 2,
    0,
  );
}

export function gradePermilleAt(profile: GradeSection[], positionM: number): number {
  let grade = 0;
  for (const section of profile) {
    if (section.startM > positionM) break;
    grade = section.gradePermille;
  }
  return grade;
}

/**
 * Hangabtriebskraft. Jeder Wagen zählt mit der Neigung unter seiner Mitte,
 * ein langer Zug liegt so auch nur teilweise in der Steigung.
 */
export function gradeForceN(train: Train, profile: GradeSection[], frontM: number): number {
  let offsetM = 0;
  let forceN = 0;
  for (const v of train.vehicles) {
    const centreM = frontM - offsetM - v.lengthM / 2;
    forceN += v.massKg * GRAVITY_MPS2 * (gradePermilleAt(profile, centreM) / 1000);
    offsetM += v.lengthM;
  }
  return forceN;
}

/** Träge Masse einschließlich der drehenden Teile. */
export function inertialMassKg(train: Train): number {
  return train.vehicles.reduce((sum, v) => sum + v.massKg * v.rotatingMassFactor, 0);
}
