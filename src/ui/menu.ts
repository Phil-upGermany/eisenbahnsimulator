/** Menü mit Zugauswahl, Anzeigen und Tastenübersicht. */
import type { Command } from "../input/commands";

/** Häkchen, dessen Zustand in der Adresse steht (z. B. ?leiste=aus). */
export function setupToggle(box: HTMLInputElement, param: string, target: HTMLElement) {
  const url = new URL(location.href);
  box.checked = url.searchParams.get(param) !== "aus";
  target.hidden = !box.checked;
  box.addEventListener("change", () => {
    const next = new URL(location.href);
    if (box.checked) next.searchParams.delete(param);
    else next.searchParams.set(param, "aus");
    history.replaceState(null, "", next);
    target.hidden = !box.checked;
  });
}

/** Gamepad im Menü: Die Fahrbefehle werden dort zur Auswahl umgedeutet. */
function navigate(dialog: HTMLDialogElement, command: Command) {
  const items = [...dialog.querySelectorAll<HTMLElement>("button, select, input")].filter(
    (item) => !(item as HTMLButtonElement).disabled,
  );
  const current = document.activeElement as HTMLElement;
  const move = (by: number) => {
    const index = items.indexOf(current);
    items[(index + by + items.length) % items.length]?.focus();
  };

  if (command.type === "afbStep") move(-command.dir);
  else if (command.type === "step" && command.lever === "drive") move(-command.dir);
  else if (command.type === "step" && command.lever === "trainBrake") move(command.dir);
  else if (command.type === "directionStep" && current instanceof HTMLSelectElement) {
    // Erst A übernimmt die Wahl, denn die Seite lädt dabei neu.
    current.dataset["before"] ??= current.value;
    const last = current.options.length - 1;
    current.selectedIndex = Math.min(Math.max(current.selectedIndex + command.dir, 0), last);
  } else if (command.type === "driveZero") {
    if (current instanceof HTMLSelectElement) {
      const before = current.dataset["before"];
      if (before !== undefined && before !== current.value) {
        current.dispatchEvent(new Event("change"));
      }
    } else if (items.includes(current)) current.click();
  } else if (command.type === "emergency") dialog.close();
}

export function setupMenu(dialog: HTMLDialogElement, open: HTMLButtonElement, close: HTMLButtonElement) {
  const toggle = () => {
    if (dialog.open) dialog.close();
    else dialog.showModal();
  };
  open.addEventListener("click", toggle);
  close.addEventListener("click", toggle);
  return {
    toggle,
    handle: (command: Command) => navigate(dialog, command),
    get isOpen() {
      return dialog.open;
    },
  };
}
