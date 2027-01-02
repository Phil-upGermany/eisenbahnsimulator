/** Maus und Finger: ziehen an Hebeln, drücken auf Knöpfe. */
import type { Command, Send } from "./commands";

export function bindButton(button: HTMLButtonElement, command: Command, send: Send) {
  button.addEventListener("click", () => {
    send(command);
    button.blur();
  });
}

/** Wirkt, solange Finger oder Maustaste unten sind. */
export function bindHold(button: HTMLButtonElement, pressed: Command, released: Command, send: Send) {
  button.addEventListener("pointerdown", (event) => {
    button.setPointerCapture(event.pointerId);
    send(pressed);
  });
  // Kommt nach Loslassen und nach Abbruch gleichermaßen.
  button.addEventListener("lostpointercapture", () => {
    send(released);
    button.blur();
  });
}

/**
 * Senkrechter Hebel: Die Lage des Fingers in der Bahn ergibt `top` (ganz oben)
 * bis `bottom` (ganz unten), gerundet auf die Rasten.
 */
export function bindLever(
  slot: HTMLElement,
  range: { top: number; bottom: number; step: number },
  onValue: (value: number) => void,
) {
  const read = (event: PointerEvent) => {
    const box = slot.getBoundingClientRect();
    const share = Math.min(Math.max((event.clientY - box.top) / box.height, 0), 1);
    const value = range.top + share * (range.bottom - range.top);
    onValue(Math.round(value / range.step) * range.step);
  };
  slot.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    slot.setPointerCapture(event.pointerId);
    read(event);
  });
  slot.addEventListener("pointermove", (event) => {
    if (slot.hasPointerCapture(event.pointerId)) read(event);
  });
}
