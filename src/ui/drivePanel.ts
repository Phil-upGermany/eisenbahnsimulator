import type { Controls } from "../sim/types";

/**
 * Vorläufige Bedienung zum Testen. Wird in Meilenstein 4 durch den Führerstand
 * und die gemeinsame Eingabeschicht ersetzt.
 */
const MODES: Record<string, Controls> = {
  gas: { throttle: 1, electricBrake: 0, pneumaticBrake: 0 },
  rollen: { throttle: 0, electricBrake: 0, pneumaticBrake: 0 },
  bremse: { throttle: 0, electricBrake: 1, pneumaticBrake: 0.6 },
};

export function setupDrivePanel(panel: HTMLElement, controls: Controls) {
  const buttons = [...panel.querySelectorAll("button")];
  const choose = (button: HTMLButtonElement) => {
    Object.assign(controls, MODES[button.dataset["mode"]!]);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b === button));
  };
  for (const button of buttons) button.addEventListener("click", () => choose(button));
}
