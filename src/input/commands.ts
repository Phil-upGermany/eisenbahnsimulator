/** Alle Eingabegeräte liefern dieselben Befehle. */
import type { CabCommand } from "../sim/cab";

export type Command =
  | CabCommand
  | { type: "zoomIn" }
  | { type: "zoomOut" }
  | { type: "zoomAuto" }
  /** Zwischen automatischem Zoom und der jetzigen Sicht umschalten. */
  | { type: "zoomAutoToggle" }
  /** Ertönt, solange gedrückt. */
  | { type: "horn"; on: boolean }
  | { type: "radioToggle" }
  | { type: "radioStep"; dir: 1 | -1 }
  | { type: "map" }
  | { type: "menu" }
  | MenuCommand;

/** Bedienung des Menüs mit dem Gamepad. */
export type MenuCommand =
  | { type: "menuMove"; dir: 1 | -1 }
  /** Links/rechts: verstellt Schieberegler, sonst wie `menuMove`. */
  | { type: "menuAdjust"; dir: 1 | -1 }
  | { type: "menuScroll"; dir: 1 | -1 }
  | { type: "menuOk" }
  | { type: "menuBack" };

export type Send = (command: Command) => void;

/** Was eine Taste oder ein Gamepad-Knopf auslösen kann. */
export interface Action {
  /** `fresh` ist false, wenn die Taste nur weiter gehalten wird. */
  command: (fresh: boolean) => Command;
  /** Beim Halten wiederholen. */
  repeat: boolean;
  /** Wird beim Loslassen gesendet. */
  released?: Command;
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
  pantographUp: once({ type: "pantograph", up: true }),
  pantographDown: once({ type: "pantograph", up: false }),
  pantographToggle: once({ type: "pantograph" }),
  horn: { ...once({ type: "horn", on: true }), released: { type: "horn", on: false } },
  radioToggle: once({ type: "radioToggle" }),
  radioNext: once({ type: "radioStep", dir: 1 }),
  radioPrevious: once({ type: "radioStep", dir: -1 }),
  zoomIn: held({ type: "zoomIn" }),
  zoomOut: held({ type: "zoomOut" }),
  zoomAuto: once({ type: "zoomAuto" }),
  zoomAutoToggle: once({ type: "zoomAutoToggle" }),
  map: once({ type: "map" }),
  menu: once({ type: "menu" }),
  menuNext: held({ type: "menuMove", dir: 1 }),
  menuPrevious: held({ type: "menuMove", dir: -1 }),
  menuMore: held({ type: "menuAdjust", dir: 1 }),
  menuLess: held({ type: "menuAdjust", dir: -1 }),
  menuScrollUp: held({ type: "menuScroll", dir: -1 }),
  menuScrollDown: held({ type: "menuScroll", dir: 1 }),
  menuOk: once({ type: "menuOk" }),
  menuBack: once({ type: "menuBack" }),
} satisfies Record<string, Action>;

export type ActionName = keyof typeof ACTIONS;
