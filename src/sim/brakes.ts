import { GRAVITY_MPS2 } from "./forces";
import type { Traction, Train } from "./types";

/** Unterhalb dieser Werte lässt die elektrische Bremse nach bzw. fällt aus. */
const FADE_END_MPS = 1;
const FADE_START_MPS = 3;
/** Grenze, ab der die Räder rutschen würden (Schätzung, Anteil der Gewichtskraft). */
const MAX_BRAKE_ADHESION = 0.15;

export function electricBrakeForceN(traction: Traction, speedMps: number): number {
  const speed = Math.abs(speedMps);
  const fade = Math.min(Math.max((speed - FADE_END_MPS) / (FADE_START_MPS - FADE_END_MPS), 0), 1);
  if (fade === 0) return 0;
  return fade * Math.min(traction.electricBrakeForceN, traction.electricBrakePowerW / speed);
}

/**
 * Rechnet die Druckluftbremse einen Schritt weiter. Der Befehl erreicht die
 * hinteren Wagen später, und jeder Wagen baut den Druck erst allmählich auf.
 */
export function stepPneumaticBrake(
  train: Train,
  demands: number[],
  levels: number[],
  demand: number,
  dtS: number,
) {
  const trainLengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);
  const keep = Math.ceil(trainLengthM / train.brakeSignalSpeedMps / dtS) + 1;
  const brakeDemands = [demand, ...demands].slice(0, keep);

  let distanceM = 0;
  const brakeLevels = train.vehicles.map((v, i) => {
    const delaySteps = Math.floor(distanceM / train.brakeSignalSpeedMps / dtS);
    distanceM += v.lengthM;
    const target = brakeDemands[delaySteps] ?? 0;
    const level = levels[i] ?? 0;
    return target > level
      ? Math.min(target, level + dtS / v.brakeApplyS)
      : Math.max(target, level - dtS / v.brakeReleaseS);
  });
  return { brakeDemands, brakeLevels };
}

export function pneumaticBrakeForceN(train: Train, levels: number[]): number {
  return train.vehicles.reduce(
    (sum, v, i) => sum + (levels[i] ?? 0) * v.pneumaticBrakeForceN,
    0,
  );
}

export function maxBrakeForceN(train: Train): number {
  const massKg = train.vehicles.reduce((sum, v) => sum + v.massKg, 0);
  return MAX_BRAKE_ADHESION * massKg * GRAVITY_MPS2;
}
