/**
 * Gegenverkehr, der dauerhaft auf einem Ring kreist. Gezählt wird in Metern entlang des
 * Rings in der eigenen Fahrtrichtung; der Gegenverkehr fährt also zu kleineren Werten.
 * Jeder Zug hält Abstand zum Vordermann und bleibt vor gesperrten Stellen stehen.
 */

export interface RingTrain {
  id: string;
  name: string;
  lengthM: number;
  maxSpeedMps: number;
  /** Haltezeit an jedem Haltepunkt; 0 = fährt durch. */
  stopS: number;
  startM: number;
}

export interface RingLine {
  lengthM: number;
  /** Tempolimits, aufsteigend nach `startM`. */
  limits: { startM: number; speedMps: number }[];
  /** Haltepunkte für die Zugspitze. */
  stops: number[];
}

/** Stelle, an der ein anderer Zug das Gegengleis kreuzt. */
export interface RingZone {
  fromM: number;
  toM: number;
}

export interface RingTrainState {
  frontM: number;
  speedMps: number;
  waitS: number;
  /** Haltepunkt, an dem der Zug zuletzt gehalten hat. */
  servedM: number | null;
}

/** Beschleunigung und Bremsverzögerung aller Züge auf dem Ring (frei gewählt). */
const ACCELERATION_MPS2 = 0.4;
const BRAKING_MPS2 = 0.5;
/** Abstand, den ein Zug zum Vordermann und zu gesperrten Stellen hält. */
const GAP_M = 150;
const ZONE_GAP_M = 30;

/** Rest beim Teilen, auch für negative Zahlen zwischen 0 und `length`. */
export const wrap = (value: number, length: number) => ((value % length) + length) % length;

export const createRingStates = (trains: RingTrain[]): RingTrainState[] =>
  trains.map((t) => ({ frontM: t.startM, speedMps: 0, waitS: 0, servedM: null }));

/** Weg, den ein Zug mit der Spitze bei `frontM` bis `toM` zurücklegt. */
const distance = (line: RingLine, frontM: number, toM: number) => wrap(frontM - toM, line.lengthM);

/** Steht oder fährt der Zug mit irgendeinem Teil in der Zone? */
function isInside(line: RingLine, train: RingTrain, state: RingTrainState, zone: RingZone) {
  // Der Zug reicht von der Spitze aus zu größeren Werten.
  return (
    wrap(state.frontM - zone.fromM, line.lengthM) <= zone.toM - zone.fromM ||
    wrap(zone.fromM - state.frontM, line.lengthM) < train.lengthM
  );
}

/** Ist die Zone belegt, oder könnte ein Zug davor nicht mehr anhalten? */
export function isZoneBusy(
  line: RingLine,
  trains: RingTrain[],
  states: RingTrainState[],
  zone: RingZone,
): boolean {
  return trains.some((train, i) => {
    const state = states[i]!;
    const neededM = state.speedMps ** 2 / (2 * BRAKING_MPS2) + ZONE_GAP_M + 20;
    return (
      isInside(line, train, state, zone) || distance(line, state.frontM, zone.toM) < neededM
    );
  });
}

function limitAt({ limits }: RingLine, positionM: number): number {
  let speed = limits[limits.length - 1]?.speedMps ?? Infinity;
  for (const section of limits) {
    if (section.startM > positionM) break;
    speed = section.speedMps;
  }
  return speed;
}

export function stepRing(
  line: RingLine,
  trains: RingTrain[],
  states: RingTrainState[],
  blocked: RingZone[],
  dtS: number,
): RingTrainState[] {
  return states.map((state, i) => {
    const train = trains[i]!;
    if (state.waitS > 0) return { ...state, speedMps: 0, waitS: state.waitS - dtS };

    /** Höchstens so schnell, dass der Zug nach `restM` noch auf `speedMps` kommt. */
    const brakeTo = (restM: number, speedMps = 0) =>
      Math.sqrt(speedMps ** 2 + 2 * BRAKING_MPS2 * Math.max(restM, 0));
    let wanted = Math.min(train.maxSpeedMps, limitAt(line, state.frontM));
    // Langsamere Abschnitte beginnen für den Gegenverkehr an ihrem hinteren Ende.
    line.limits.forEach(({ speedMps }, l) => {
      const endM = line.limits[l + 1]?.startM ?? line.lengthM;
      const restM = distance(line, state.frontM, endM);
      if (speedMps < wanted) wanted = Math.min(wanted, brakeTo(restM, speedMps));
    });
    trains.forEach((other, o) => {
      if (o === i) return;
      const restM = distance(line, state.frontM, states[o]!.frontM + other.lengthM);
      wanted = Math.min(wanted, brakeTo(restM - GAP_M));
    });
    for (const zone of blocked) {
      if (isInside(line, train, state, zone)) continue;
      wanted = Math.min(wanted, brakeTo(distance(line, state.frontM, zone.toM) - ZONE_GAP_M));
    }

    let { servedM } = state;
    if (servedM !== null) {
      // Er steht knapp vor dem Haltepunkt, deshalb zählt der Abstand in beide Richtungen.
      const pastM = distance(line, servedM, state.frontM);
      if (Math.min(pastM, line.lengthM - pastM) > 100) servedM = null;
    }
    if (train.stopS > 0) {
      for (const stopM of line.stops) {
        if (stopM === servedM) continue;
        const restM = distance(line, state.frontM, stopM);
        if (restM < 1) return { ...state, speedMps: 0, waitS: train.stopS, servedM: stopM };
        wanted = Math.min(wanted, Math.max(brakeTo(restM), 0.5));
      }
    }

    const speedMps = Math.max(
      Math.min(wanted, state.speedMps + ACCELERATION_MPS2 * dtS),
      state.speedMps - 2 * BRAKING_MPS2 * dtS,
      0,
    );
    const frontM = wrap(state.frontM - speedMps * dtS, line.lengthM);
    return { frontM, speedMps, waitS: 0, servedM };
  });
}
