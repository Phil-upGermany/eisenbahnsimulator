import type { ActionName, Send } from "./commands";
import { createRepeater } from "./repeater";

/** Nach Lage der Taste (`event.code`), damit WASD überall gleich liegt. */
const BY_CODE: Record<string, ActionName> = {
  KeyW: "driveUp",
  ArrowUp: "driveUp",
  KeyS: "driveDown",
  ArrowDown: "driveDown",
  Space: "driveZero",
  KeyD: "brakeApply",
  ArrowRight: "brakeApply",
  KeyA: "brakeRelease",
  ArrowLeft: "brakeRelease",
  KeyE: "directApply",
  KeyQ: "directRelease",
  KeyR: "forward",
  KeyF: "backward",
  KeyT: "afbToggle",
  KeyV: "afbUp",
  KeyC: "afbDown",
  Backspace: "emergency",
  KeyP: "pantographToggle",
  KeyH: "horn",
  KeyJ: "radioToggle",
  KeyN: "radioNext",
  KeyB: "radioPrevious",
  KeyM: "map",
  Escape: "menu",
};

/** Nach aufgedrucktem Zeichen (`event.key`). */
const BY_KEY: Record<string, ActionName> = { "+": "zoomIn", "-": "zoomOut", "0": "zoomAuto" };

export function actionForKey(code: string, key: string): ActionName | undefined {
  return BY_CODE[code] ?? BY_KEY[key];
}

/** `isBlocked`: z. B. bei offenem Menü gehört die Tastatur dem Menü (außer Escape). */
export function setupKeyboard(send: Send, isBlocked: () => boolean) {
  const repeater = createRepeater(send);
  const actionOf = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
    const action = actionForKey(event.code, event.key);
    return action !== "menu" && isBlocked() ? undefined : action;
  };

  addEventListener("keydown", (event) => {
    const action = actionOf(event);
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return;
    // Falls der Browser ein Loslassen verschluckt hat, zählt der neue Druck trotzdem.
    repeater.release(event.code);
    repeater.press(event.code, action);
  });
  addEventListener("keyup", (event) => {
    // Sonst „klickt“ die Leertaste den zuletzt benutzten Knopf.
    if (actionOf(event)) event.preventDefault();
    repeater.release(event.code);
  });
  addEventListener("blur", () => repeater.releaseAll());

  return { update: repeater.update };
}
