/**
 * Menü: Änderungen gelten und werden gespeichert erst bei „Übernehmen“. Wer
 * ohne Übernehmen schließt, wird vorher gefragt.
 */
import type { Command } from "../input/commands";
import { applySettings } from "./settings";

export interface Field {
  /** Name in der Adresse. */
  param: string;
  control: HTMLSelectElement | HTMLInputElement;
  /** Gerade gültiger Wert, siehe `applySettings`. */
  value: string;
  /** Sofort wirksame Änderung ohne Neuladen. */
  onApply?: (value: string) => void;
}

interface Parts {
  dialog: HTMLDialogElement;
  question: HTMLDialogElement;
  open: HTMLButtonElement;
  apply: HTMLButtonElement;
  cancel: HTMLButtonElement;
  discard: HTMLButtonElement;
  keep: HTMLButtonElement;
}

function read({ control }: Field): string {
  if (control instanceof HTMLInputElement) return control.checked ? "" : "aus";
  return control.value;
}

function write({ control }: Field, value: string) {
  if (control instanceof HTMLInputElement) control.checked = value !== "aus";
  else control.value = value;
}

export function setupMenu(
  parts: Parts,
  fields: Field[],
  onReset: () => void,
  /** Speichert alle Werte dauerhaft; `false`, wenn das nicht geht. */
  save: (values: Record<string, string>) => Promise<boolean>,
) {
  const { dialog, question } = parts;
  /** Auswahlfeld, das gerade mit dem Gamepad verstellt wird. */
  let editing: { select: HTMLSelectElement; before: number } | null = null;

  const changed = () => fields.filter((f) => read(f) !== f.value);

  function stopEditing(restore: boolean) {
    if (!editing) return;
    if (restore) editing.select.selectedIndex = editing.before;
    editing.select.classList.remove("waehlt");
    editing.select.dispatchEvent(new Event("change"));
    editing = null;
  }

  function close() {
    stopEditing(true);
    question.close();
    dialog.close();
  }

  function open() {
    for (const field of fields) write(field, field.value);
    onReset();
    // Was zur Wahl steht, kann sich dadurch geändert haben (z. B. die Wagenzahlen).
    for (const field of fields) write(field, field.value);
    dialog.showModal();
  }

  function cancel() {
    if (changed().length === 0) close();
    else question.showModal();
  }

  async function apply() {
    const changes: string[] = [];
    for (const field of changed()) {
      field.value = read(field);
      changes.push(field.param);
      field.onApply?.(field.value);
    }
    close();
    if (changes.length === 0) return;
    const values = Object.fromEntries(fields.map((f) => [f.param, f.value]));
    const stored = await save(values);
    const next = applySettings(location.href, values, changes, stored);
    if (next.reload) location.assign(next.href);
    else history.replaceState(null, "", next.href);
  }

  /** ☰, Escape und Start: öffnen, abbrechen bzw. zurück aus der Rückfrage. */
  function toggle() {
    if (question.open) question.close();
    else if (dialog.open) cancel();
    else open();
  }

  /** Gamepad im Menü: Die Fahrbefehle werden dort zur Menüsteuerung umgedeutet. */
  function handle(command: Command) {
    const top = question.open ? question : dialog;
    const items = [...top.querySelectorAll<HTMLElement>("button, select, input")].filter(
      (item) => !(item as HTMLButtonElement).disabled,
    );
    const current = document.activeElement as HTMLElement;
    const move = (by: number) => {
      if (editing) {
        const { select } = editing;
        const last = select.options.length - 1;
        select.selectedIndex = Math.min(Math.max(select.selectedIndex + by, 0), last);
        return;
      }
      const index = items.indexOf(current);
      const next = index < 0 ? 0 : (index + by + items.length) % items.length;
      items[next]?.focus();
    };

    // Steuerkreuz und linker Stick wählen, der rechte Stick rollt die Seite.
    if (command.type === "afbStep") move(-command.dir);
    else if (command.type === "directionStep") move(command.dir);
    else if (command.type === "step" && command.lever === "trainBrake") move(command.dir);
    else if (command.type === "step" && command.lever === "drive") {
      top.scrollBy({ top: -command.dir * 60 });
    } else if (command.type === "driveZero") {
      // A: auswählen bzw. bestätigen
      if (editing) stopEditing(false);
      else if (current instanceof HTMLSelectElement && items.includes(current)) {
        editing = { select: current, before: current.selectedIndex };
        current.classList.add("waehlt");
      } else if (items.includes(current)) current.click();
    } else if (command.type === "emergency") {
      // B: einen Schritt zurück
      if (editing) stopEditing(true);
      else toggle();
    }
  }

  parts.open.addEventListener("click", toggle);
  parts.cancel.addEventListener("click", cancel);
  parts.apply.addEventListener("click", apply);
  parts.discard.addEventListener("click", close);
  parts.keep.addEventListener("click", () => question.close());

  return {
    toggle,
    handle,
    /** Schließt das Menü, falls nichts Unübernommenes darin steht. */
    closeIfUnchanged(): boolean {
      if (changed().length > 0) return false;
      close();
      return true;
    },
    get isOpen() {
      return dialog.open;
    },
  };
}
