/**
 * Züge, die von selbst fahren. Sie folgen einem festen Plan: Sobald der eigene Zug eine
 * Stelle erreicht, fahren sie los und verschwinden am Ende ihres Wegs wieder.
 */

export interface NpcSpec {
  id: string;
  /** Name in Meldungen, z. B. „ICE“. */
  name: string;
  lengthM: number;
  /** Lage der Zugspitze am Anfang und Ende; `endM < startM` = Gegenrichtung. */
  startM: number;
  endM: number;
  speedMps: number;
  /** Fährt los, wenn die Spitze des eigenen Zuges hier angekommen ist. */
  triggerM: number;
  delayS: number;
  /** Steht vorher schon sichtbar da und fährt aus dem Stand an. */
  waiting: boolean;
}

export interface NpcState {
  phase: "waiting" | "running" | "gone";
  frontM: number;
  speedMps: number;
  /** Zeit bis zur Abfahrt, sobald der Zug ausgelöst wurde. */
  delayS: number;
  triggered: boolean;
}

/** Was die Darstellung von einem fremden Zug wissen muss. */
export interface NpcView {
  visible: boolean;
  frontM: number;
}

/** Anfahrbeschleunigung aller fremden Züge (frei gewählt). */
const ACCELERATION_MPS2 = 0.6;

export const npcDirection = (spec: Pick<NpcSpec, "startM" | "endM">): 1 | -1 =>
  spec.endM >= spec.startM ? 1 : -1;

/** Lage des Zugschlusses. */
export const npcRearM = (spec: NpcSpec, state: NpcState) =>
  state.frontM - npcDirection(spec) * spec.lengthM;

export function createNpcStates(specs: NpcSpec[]): NpcState[] {
  return specs.map((spec) => ({
    phase: "waiting",
    frontM: spec.startM,
    speedMps: spec.waiting ? 0 : spec.speedMps,
    delayS: spec.delayS,
    triggered: false,
  }));
}

export function stepNpcs(
  specs: NpcSpec[],
  states: NpcState[],
  playerFrontM: number,
  dtS: number,
  /** Ist der Weg frei? Sonst wartet der Zug vor der Abfahrt weiter. */
  mayStart: (spec: NpcSpec) => boolean = () => true,
): NpcState[] {
  return states.map((state, i) => {
    if (state.phase === "gone") return state;
    const spec = specs[i]!;
    if (state.phase === "waiting") {
      const triggered = state.triggered || playerFrontM >= spec.triggerM;
      if (!triggered) return state;
      const delayS = state.delayS - dtS;
      const starts = delayS <= 0 && mayStart(spec);
      return { ...state, triggered, delayS, phase: starts ? "running" : "waiting" };
    }
    const direction = npcDirection(spec);
    const speedMps = Math.min(state.speedMps + ACCELERATION_MPS2 * dtS, spec.speedMps);
    const next = { ...state, speedMps, frontM: state.frontM + direction * speedMps * dtS };
    const arrived = (npcRearM(spec, next) - spec.endM) * direction >= 0;
    return arrived ? { ...next, phase: "gone" } : next;
  });
}

/** Hat der Zug eine Stelle mit seiner ganzen Länge passiert? */
export function hasPassed(spec: NpcSpec, state: NpcState, positionM: number): boolean {
  return (
    state.phase === "gone" ||
    (state.phase === "running" && (npcRearM(spec, state) - positionM) * npcDirection(spec) >= 0)
  );
}
