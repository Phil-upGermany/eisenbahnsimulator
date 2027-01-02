/**
 * Was gerade zu hören ist, als reine Rechnung: aus der Fahrt werden Lautstärken (0 bis 1)
 * und Tonhöhen. Alle Werte sind nach Gefühl gewählt, nicht gemessen.
 */

/** Klang eines Triebfahrzeugs (kommt aus `content/trains/`). */
export interface SoundProfile {
  /** Ton des Stromrichters beim Anfahren. */
  inverterHz: number;
  /** Grundton des Motors je km/h. */
  motorHzPerKmh: number;
  hornHz: number[];
}

export interface RideSound {
  /** Betrag der Geschwindigkeit. */
  speedMps: number;
  /** Wie stark die Motoren ziehen oder elektrisch bremsen, 0 bis 1. */
  effort: number;
  /** Angelegter Anteil der Druckluftbremse nahe der Zugspitze. */
  brakeLevel: number;
  /** Änderung davon je Sekunde; positiv beim Anlegen. */
  brakeChangePerS: number;
  powered: boolean;
  /** null = gerades Gleis. */
  curveRadiusM: number | null;
  /** Nähe (0 bis 1) und Tempo eines vorbeifahrenden Zuges. */
  passing: { closeness: number; speedMps: number };
}

export interface Tone {
  gain: number;
  hz: number;
}

export interface Levels {
  motor: Tone;
  hum: Tone;
  roll: Tone;
  hiss: Tone;
  brakeSqueal: Tone;
  curveSqueal: Tone;
  passing: Tone;
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

/** Engere Kurven als diese quietschen, ab der zweiten Grenze so laut wie möglich. */
const SQUEAL_BELOW_M = 480;
const FULL_SQUEAL_M = 200;
/** Takte je Motorumdrehung, zwischen denen der Stromrichter umschaltet. */
const PULSES = [21, 15, 11, 7, 5, 3];

/** Das „Singen“ beim Anfahren: erst ein fester Ton, dann steigt er und springt mehrmals zurück. */
export function motorHz({ inverterHz, motorHzPerKmh }: SoundProfile, speedKmh: number): number {
  const baseHz = motorHzPerKmh * speedKmh;
  if (baseHz * PULSES[0]! <= inverterHz) return inverterHz;
  const pulses = PULSES.find((p) => p * baseHz <= inverterHz * 1.5) ?? PULSES[PULSES.length - 1]!;
  return pulses * baseHz;
}

export function soundLevels(profile: SoundProfile, ride: RideSound): Levels {
  const { speedMps: v, brakeLevel } = ride;
  const curve = clamp01(
    (SQUEAL_BELOW_M - (ride.curveRadiusM ?? Infinity)) / (SQUEAL_BELOW_M - FULL_SQUEAL_M),
  );
  // Kurz vor dem Halten quietschen die Bremsen am lautesten.
  const nearlyStopped = v < 0.2 ? 0 : clamp01((7 - v) / 5);
  const passBy = ride.passing.closeness * clamp01(ride.passing.speedMps / 35);
  return {
    motor: {
      // Bei hohem Tempo übertönt das Rollen den Antrieb.
      gain: ride.powered ? 0.2 * Math.sqrt(clamp01(ride.effort)) * (1 - 0.6 * clamp01(v / 50)) : 0,
      hz: motorHz(profile, v * 3.6),
    },
    hum: { gain: ride.powered ? 0.06 : 0, hz: 100 },
    roll: { gain: 0.75 * clamp01(v / 55) ** 0.7, hz: 120 + 38 * v },
    // Lösen zischt etwas lauter als Anlegen.
    hiss: {
      gain: clamp01((ride.brakeChangePerS < 0 ? 1.6 : 1) * Math.abs(ride.brakeChangePerS)) * 0.3,
      hz: 4200,
    },
    brakeSqueal: { gain: 0.07 * clamp01(brakeLevel * 1.5) * nearlyStopped, hz: 2350 },
    curveSqueal: { gain: 0.06 * curve * clamp01((v - 3) / 8), hz: 3100 },
    passing: { gain: 0.6 * passBy, hz: 300 + 30 * ride.passing.speedMps },
  };
}

/** Radius der Kurve an einer Stelle. */
export function curveRadiusAt(
  curves: { startM: number; lengthM: number; radiusM: number }[],
  positionM: number,
): number | null {
  const at = curves.find((c) => positionM >= c.startM && positionM <= c.startM + c.lengthM);
  return at ? at.radiusM : null;
}

/** Nähe eines Zuges zum Zuhörer: 1 = direkt daneben. */
export function closeness(
  listenerM: number,
  { frontM, direction, lengthM }: { frontM: number; direction: 1 | -1; lengthM: number },
): number {
  const rearM = frontM - direction * lengthM;
  const distanceM = Math.max(
    Math.min(frontM, rearM) - listenerM,
    listenerM - Math.max(frontM, rearM),
    0,
  );
  return Math.exp(-distanceM / 25);
}

/** Abstand der Drehgestelle zur Zugspitze; weiter hinten hört man sie nicht mehr. */
export function bogieOffsetsM(vehicleLengthsM: number[], vehicles = 5): number[] {
  let startM = 0;
  return vehicleLengthsM.slice(0, vehicles).flatMap((lengthM) => {
    const offsets = [startM + lengthM * 0.15, startM + lengthM * 0.85];
    startM += lengthM;
    return offsets;
  });
}

/** Wie viele Drehgestelle auf dem letzten Stück Weg über eine Weiche gerollt sind. */
export function countClacks(
  offsetsM: number[],
  switchesM: number[],
  fromM: number,
  toM: number,
): number {
  const [lowM, highM] = [Math.min(fromM, toM), Math.max(fromM, toM)];
  return offsetsM.reduce(
    (sum, offsetM) =>
      sum + switchesM.filter((s) => s > lowM - offsetM && s <= highM - offsetM).length,
    0,
  );
}
