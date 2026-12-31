import type { ActionName, Send } from "./commands";
import { createRepeater } from "./repeater";

/** Knopfnummern nach der Standardbelegung des Browsers (Xbox-Bezeichnungen). */
const BUTTONS: Record<number, ActionName> = {
  0: "driveZero", // A
  1: "emergency", // B
  2: "map", // X
  3: "afbToggle", // Y
  4: "directRelease", // LB
  5: "directApply", // RB
  6: "zoomOut", // LT
  7: "zoomIn", // RT
  9: "menu", // Start
  11: "zoomAuto", // rechten Stick drücken
  12: "afbUp",
  13: "afbDown",
  14: "backward",
  15: "forward",
};

/** Senkrechte Achsen der Sticks; nach oben ist negativ. */
const STICKS = [
  { axis: 1, up: "brakeRelease", down: "brakeApply" },
  { axis: 3, up: "driveUp", down: "driveDown" },
] as const;

const STICK_THRESHOLD = 0.5;

export interface PadState {
  buttons: readonly { pressed: boolean }[];
  axes: readonly number[];
}

/** Welche Aktionen gerade gehalten werden, je Knopf bzw. Stickrichtung. */
export function padActions(pad: PadState): Map<string, ActionName> {
  const active = new Map<string, ActionName>();
  for (const [index, action] of Object.entries(BUTTONS)) {
    if (pad.buttons[Number(index)]?.pressed) active.set(`knopf${index}`, action);
  }
  for (const { axis, up, down } of STICKS) {
    const value = pad.axes[axis] ?? 0;
    if (value < -STICK_THRESHOLD) active.set(`stick${axis}oben`, up);
    if (value > STICK_THRESHOLD) active.set(`stick${axis}unten`, down);
  }
  return active;
}

export function setupGamepad(send: Send) {
  const repeater = createRepeater(send);
  let previous = new Map<string, ActionName>();

  return {
    /** Gamepads melden keine Ereignisse, deshalb in jedem Bild abfragen. */
    update(dtS: number) {
      const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
      const active = pad ? padActions(pad) : new Map<string, ActionName>();
      for (const source of previous.keys()) {
        if (!active.has(source)) repeater.release(source);
      }
      repeater.update(dtS);
      for (const [source, action] of active) {
        if (!previous.has(source)) repeater.press(source, action);
      }
      previous = active;
    },
  };
}
