/** Alle Eingabegeräte liefern dieselben Befehle. */
import type { CabCommand } from "../sim/cab";

export type Command =
  | CabCommand
  | { type: "zoomIn" }
  | { type: "zoomOut" }
  | { type: "zoomAuto" }
  | { type: "map" }
  | { type: "menu" };

export type Send = (command: Command) => void;

/** Was eine Taste oder ein Gamepad-Knopf auslösen kann. */
export interface Action {
  /** `fresh` ist false, wenn die Taste nur weiter gehalten wird. */
  command: (fresh: boolean) => Command;
  /** Beim Halten wiederholen. */
  repeat: boolean;
}

const once = (command: Command): Action => ({ command: () => command, repeat: false });
const held = (command: Command): Action => ({ command: () => command, repeat: true });
const step = (lever: "drive" | "trainBrake" | "directBrake", dir: 1 | -1): Action => ({
  command: (fresh) => ({ type: "step", lever, dir, fresh }),
  repeat: true,
});

export const ACTIONS = {
  driveUp: step("drive", 1),
  driveDown: step("drive", -1),
  driveZero: once({ type: "driveZero" }),
  brakeApply: step("trainBrake", 1),
  brakeRelease: step("trainBrake", -1),
  directApply: step("directBrake", 1),
  directRelease: step("directBrake", -1),
  forward: once({ type: "directionStep", dir: 1 }),
  backward: once({ type: "directionStep", dir: -1 }),
  afbToggle: once({ type: "afbToggle" }),
  afbUp: held({ type: "afbStep", dir: 1 }),
  afbDown: held({ type: "afbStep", dir: -1 }),
  emergency: once({ type: "emergency" }),
  zoomIn: held({ type: "zoomIn" }),
  zoomOut: held({ type: "zoomOut" }),
  zoomAuto: once({ type: "zoomAuto" }),
  map: once({ type: "map" }),
  menu: once({ type: "menu" }),
} satisfies Record<string, Action>;

export type ActionName = keyof typeof ACTIONS;
