/**
 * Führerstandlogik als reine Rechnung: Befehle verstellen Hebel, die
 * Hebelstellungen ergeben die Steuerwerte für die Physik.
 */
import { afbControl } from "./afb";
import type { Controls, Direction } from "./types";

/** Was ein bestimmter Führerstand kann (kommt aus `content/cabs/`). */
export interface CabSpec {
  driveLever: {
    step: number;
    /** Anteil, mit dem der Fahrschalter beim Bremsen die Druckluftbremse mitnimmt. */
    pneumaticShare: number;
  };
  trainBrakeStep: number;
  /** null = keine direkte Bremse vorhanden. */
  directBrakeStep: number | null;
  afb: { stepKmh: number; maxKmh: number } | null;
}

export interface CabState {
  /** -1 (volle Bremse) bis 1 (volle Zugkraft). */
  drive: number;
  trainBrake: number;
  directBrake: number;
  direction: Direction;
  afbOn: boolean;
  afbTargetKmh: number;
  emergency: boolean;
  /** Gewünschte Stellung; bis der Stromabnehmer dort ist, vergehen einige Sekunden. */
  pantographUp: boolean;
}

export type Lever = "drive" | "trainBrake" | "directBrake";

export type CabCommand =
  /** `fresh`: Taste neu gedrückt (nicht nur gehalten). */
  | { type: "step"; lever: Lever; dir: 1 | -1; fresh: boolean }
  | { type: "set"; lever: Lever; value: number }
  | { type: "driveZero" }
  | { type: "directionStep"; dir: 1 | -1 }
  | { type: "direction"; value: Direction }
  | { type: "afbToggle" }
  | { type: "afbStep"; dir: 1 | -1 }
  /** Ohne `up` in die jeweils andere Stellung. */
  | { type: "pantograph"; up?: boolean }
  | { type: "emergency" };

/** Langsamer gilt der Zug als stehend. */
export const STANDSTILL_MPS = 0.1;

export function createCabState(): CabState {
  return {
    drive: 0,
    trainBrake: 0,
    directBrake: 0,
    direction: 1,
    afbOn: false,
    afbTargetKmh: 0,
    emergency: false,
    pantographUp: true,
  };
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
/** Verhindert Werte wie 0,30000000000000004. */
const tidy = (v: number) => Math.round(v * 1000) / 1000;

function setLever(spec: CabSpec, state: CabState, lever: Lever, value: number): CabState {
  if (lever === "directBrake" && spec.directBrakeStep === null) return state;
  return { ...state, [lever]: tidy(clamp(value, lever === "drive" ? -1 : 0, 1)) };
}

function stepSize(spec: CabSpec, lever: Lever): number {
  if (lever === "drive") return spec.driveLever.step;
  return lever === "trainBrake" ? spec.trainBrakeStep : (spec.directBrakeStep ?? 0);
}

function withDirection(state: CabState, value: Direction, speedMps: number): CabState {
  // Wie beim Original nur im Stand und mit Fahrschalter in Nullstellung.
  if (Math.abs(speedMps) > STANDSTILL_MPS || state.drive !== 0) return state;
  return { ...state, direction: value };
}

/**
 * Während der Fahrt bleiben alle Hebel stehen, damit es nach dem Heben von selbst
 * weitergeht. Im Stand wird der Zug dabei abgestellt.
 */
function withPantograph(state: CabState, up: boolean, speedMps: number): CabState {
  if (up === state.pantographUp) return state;
  if (up || Math.abs(speedMps) > STANDSTILL_MPS) return { ...state, pantographUp: up };
  return {
    ...state,
    pantographUp: false,
    drive: 0,
    trainBrake: 1,
    directBrake: 0,
    direction: 0,
    afbOn: false,
  };
}

export function applyCommand(
  spec: CabSpec,
  state: CabState,
  command: CabCommand,
  speedMps: number,
): CabState {
  switch (command.type) {
    case "set":
      return setLever(spec, state, command.lever, command.value);
    case "step": {
      const { lever, dir, fresh } = command;
      const from = state[lever];
      let to = tidy(from + dir * stepSize(spec, lever));
      if (lever === "drive") {
        // Raste in Nullstellung: Wer die Taste hält, bleibt bei 0 stehen.
        if (from === 0 && !fresh) return state;
        if (from * to < 0) to = 0;
      }
      return setLever(spec, state, lever, to);
    }
    case "driveZero":
      return { ...state, drive: 0 };
    case "directionStep":
      return withDirection(state, clamp(state.direction + command.dir, -1, 1) as Direction, speedMps);
    case "direction":
      return withDirection(state, command.value, speedMps);
    case "afbToggle":
      return spec.afb ? { ...state, afbOn: !state.afbOn } : state;
    case "afbStep": {
      if (!spec.afb) return state;
      const target = state.afbTargetKmh + command.dir * spec.afb.stepKmh;
      return { ...state, afbTargetKmh: clamp(target, 0, spec.afb.maxKmh) };
    }
    case "pantograph":
      return withPantograph(state, command.up ?? !state.pantographUp, speedMps);
    case "emergency":
      if (!state.emergency) return { ...state, emergency: true, drive: 0 };
      // Lösen erst im Stand.
      return Math.abs(speedMps) > STANDSTILL_MPS ? state : { ...state, emergency: false };
  }
}

/** Zwangsbremsung durch die Strecke, z. B. nach einem Halt zeigenden Signal. */
export function forceEmergency(state: CabState): CabState {
  return { ...state, emergency: true, drive: 0 };
}

/** AFB wirkt nicht, solange von Hand gebremst wird (wie beim Vectron beschrieben). */
export function afbIsActive(state: CabState): boolean {
  return state.afbOn && !state.emergency && state.drive >= 0 && state.trainBrake === 0;
}

export function controlsFrom(
  spec: CabSpec,
  state: CabState,
  speedMps: number,
  powered = true,
): Controls {
  const { direction } = state;
  if (state.emergency) {
    return { throttle: 0, electricBrake: 1, pneumaticBrake: 1, directBrake: 0, direction, powered };
  }
  let throttle = Math.max(state.drive, 0);
  let brake = Math.max(-state.drive, 0);
  if (afbIsActive(state)) {
    const afb = afbControl(state.afbTargetKmh, speedMps * (direction || 1), throttle);
    throttle = afb.throttle;
    brake = afb.brake;
  }
  // Unterhalb von 3 m/s lässt die elektrische Bremse nach, ohne Strom fällt sie aus: Wo der
  // Fahrschalter die Druckluftbremse mitnimmt, übernimmt sie dann ganz.
  const share = spec.driveLever.pneumaticShare;
  const blended = share > 0 ? brake * (Math.abs(speedMps) < 3 || !powered ? 1 : share) : 0;
  return {
    throttle,
    electricBrake: brake,
    pneumaticBrake: Math.max(state.trainBrake, blended),
    directBrake: state.directBrake,
    direction,
    powered,
  };
}
