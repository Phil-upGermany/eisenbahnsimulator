/** Haupt- und Vorsignale: wann sie Halt zeigen und ob der Zug eines überfahren hat. */

export type SignalBehaviour =
  /** Zeigt ab dem Start `redS` Sekunden Halt (Abfahrt abwarten). */
  | { type: "departure"; redS: number }
  /** Zeigt mit der Wahrscheinlichkeit `chance` Halt, bis der Zug davor gewartet hat. */
  | { type: "random"; chance: number; minWaitS: number; maxWaitS: number };

export interface Signal {
  id: string;
  name: string;
  /** Gleis, zu dem das Signal gehört (vorerst immer 1). */
  trackNo: number;
  /** Standort des Hauptsignals. */
  positionM: number;
  /** Standort des zugehörigen Vorsignals; null = keines. */
  distantPositionM: number | null;
  behaviour: SignalBehaviour;
}

export interface SignalState {
  stop: boolean;
  /** Wartezeit, bis das Signal auf Fahrt geht. */
  remainingS: number;
}

export function createSignalStates(signals: Signal[], random: () => number): SignalState[] {
  return signals.map(({ behaviour }) => {
    if (behaviour.type === "departure") return { stop: true, remainingS: behaviour.redS };
    const stop = random() < behaviour.chance;
    const span = behaviour.maxWaitS - behaviour.minWaitS;
    return { stop, remainingS: stop ? behaviour.minWaitS + random() * span : 0 };
  });
}

/** So weit vor dem Signal (ohne Vorsignal) zählt ein stehender Zug als wartend. */
const WAITING_RANGE_M = 300;

export function stepSignals(
  signals: Signal[],
  states: SignalState[],
  frontM: number,
  standing: boolean,
  dtS: number,
): SignalState[] {
  return states.map((state, i) => {
    if (!state.stop) return state;
    const signal = signals[i]!;
    const from = signal.distantPositionM ?? signal.positionM - WAITING_RANGE_M;
    const waiting = standing && frontM > from && frontM <= signal.positionM;
    if (signal.behaviour.type === "random" && !waiting) return state;
    const remainingS = state.remainingS - dtS;
    return remainingS <= 0 ? { stop: false, remainingS: 0 } : { stop: true, remainingS };
  });
}

/** Das Halt zeigende Signal, an dem die Zugspitze gerade vorbeigefahren ist. */
export function passedAtStop(
  signals: Signal[],
  states: SignalState[],
  fromM: number,
  toM: number,
): Signal | undefined {
  return signals.find(
    (s, i) => states[i]!.stop && fromM <= s.positionM && toM > s.positionM,
  );
}
