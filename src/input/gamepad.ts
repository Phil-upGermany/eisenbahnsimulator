import type { ActionName, Send } from "./commands";
import { createRepeater } from "./repeater";

/**
 * Knopfnummern nach der Standardbelegung des Browsers (Xbox-Bezeichnungen, PlayStation in
 * Klammern). Belegung nach Wunsch des Nutzers, angelehnt an Train Sim World.
 */
const DRIVING: Record<string, ActionName> = {
  knopf0: "driveZero", // A (✕)
  knopf1: "emergency", // B (○)
  knopf2: "map", // X (□)
  knopf3: "horn", // Y (△)
  knopf4: "brakeRelease", // LB (L1)
  knopf5: "brakeApply", // RB (R1)
  knopf6: "driveDown", // LT (L2)
  knopf7: "driveUp", // RT (R2)
  knopf8: "radioToggle", // Ansicht (Create)
  knopf9: "menu", // Menü (Options)
  knopf10: "zoomAutoToggle", // linken Stick drücken
  knopf11: "afbToggle", // rechten Stick drücken
  knopf12: "pantographUp",
  knopf13: "pantographDown",
  knopf14: "radioPrevious",
  knopf15: "radioNext",
  linksOben: "zoomIn",
  linksUnten: "zoomOut",
  linksLinks: "backward",
  linksRechts: "forward",
  rechtsOben: "afbUp",
  rechtsUnten: "afbDown",
  rechtsLinks: "directRelease",
  rechtsRechts: "directApply",
};

/** Im Menü wählen Steuerkreuz und linker Stick, der rechte Stick rollt die Seite. */
const MENU: Record<string, ActionName> = {
  knopf0: "menuOk",
  knopf1: "menuBack",
  knopf9: "menu",
  knopf12: "menuPrevious",
  knopf13: "menuNext",
  knopf14: "menuLess",
  knopf15: "menuMore",
  linksOben: "menuPrevious",
  linksUnten: "menuNext",
  linksLinks: "menuLess",
  linksRechts: "menuMore",
  rechtsOben: "menuScrollUp",
  rechtsUnten: "menuScrollDown",
};

/** Achsen der Sticks; nach links und oben ist negativ. */
const STICKS = [
  { name: "links", x: 0, y: 1 },
  { name: "rechts", x: 2, y: 3 },
] as const;

const STICK_THRESHOLD = 0.5;

export interface PadState {
  buttons: readonly { pressed: boolean }[];
  axes: readonly number[];
}

/** Gedrückte Knöpfe und Stickrichtungen. Ein schräger Stick zählt nur für die stärkere Richtung. */
function heldSources(pad: PadState): string[] {
  const held = pad.buttons.flatMap(({ pressed }, i) => (pressed ? [`knopf${i}`] : []));
  for (const { name, x, y } of STICKS) {
    const [across, down] = [pad.axes[x] ?? 0, pad.axes[y] ?? 0];
    if (Math.max(Math.abs(across), Math.abs(down)) <= STICK_THRESHOLD) continue;
    if (Math.abs(across) > Math.abs(down)) held.push(name + (across < 0 ? "Links" : "Rechts"));
    else held.push(name + (down < 0 ? "Oben" : "Unten"));
  }
  return held;
}

/** Welche Aktionen gerade gehalten werden, je Knopf bzw. Stickrichtung. */
export function padActions(pad: PadState, inMenu = false): Map<string, ActionName> {
  const layout = inMenu ? MENU : DRIVING;
  return new Map(
    heldSources(pad).flatMap((source) => {
      const action = layout[source];
      return action ? [[source, action] as const] : [];
    }),
  );
}

export function setupGamepad(send: Send, isMenuOpen: () => boolean) {
  const repeater = createRepeater(send);
  let previous = new Map<string, ActionName>();

  return {
    /** Gamepads melden keine Ereignisse, deshalb in jedem Bild abfragen. */
    update(dtS: number) {
      const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
      const active = pad ? padActions(pad, isMenuOpen()) : new Map<string, ActionName>();
      for (const [source, action] of previous) {
        // Öffnet oder schließt sich das Menü, gilt ein gehaltener Knopf erst nach neuem Druck.
        if (active.get(source) !== action) repeater.release(source);
      }
      repeater.update(dtS);
      for (const [source, action] of active) {
        if (!previous.has(source)) repeater.press(source, action);
      }
      previous = active;
    },
  };
}
