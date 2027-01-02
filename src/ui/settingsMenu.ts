/**
 * Einstellungen: Änderungen gelten und werden gespeichert erst bei „Übernehmen“. Wer
 * ohne Übernehmen geht, wird vorher gefragt.
 */
import type { Ask, Dialogs } from "./dialogs";

export interface Field {
  /** Name in den gespeicherten Einstellungen und in der Adresse. */
  param: string;
  control: HTMLSelectElement | HTMLInputElement;
  /** Gerade gültiger Wert; "" ist der Standard. */
  value: string;
  /** Sofort wirksame Änderung ohne Neuladen. */
  onApply?: (value: string) => void;
}

interface Parts {
  /** Enthält Knöpfe mit `data-tab` und dazu Seiten mit `data-page`. */
  dialog: HTMLDialogElement;
  apply: HTMLButtonElement;
  cancel: HTMLButtonElement;
}

interface Hooks {
  ask: Ask;
  onOpen: () => void;
  /** Nach jedem Schließen, mit oder ohne Übernehmen. */
  onClose: () => void;
  /** Alle Werte und die Namen der geänderten. */
  onApply: (values: Record<string, string>, changed: string[]) => void;
}

const isCheckbox = (control: Element): control is HTMLInputElement =>
  control instanceof HTMLInputElement && control.type === "checkbox";

function read({ control }: Field): string {
  if (isCheckbox(control)) return control.checked ? "" : "aus";
  return control.value;
}

function write({ control }: Field, value: string) {
  if (isCheckbox(control)) control.checked = value !== "aus";
  else control.value = value;
}

export function createSettingsMenu(
  dialogs: Dialogs,
  { dialog, apply, cancel }: Parts,
  fields: Field[],
  { ask, onOpen, onClose, onApply }: Hooks,
) {
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  const pages = [...dialog.querySelectorAll<HTMLElement>("[data-page]")];
  const showPage = (name: string) => {
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset["tab"] === name));
    for (const page of pages) page.hidden = page.dataset["page"] !== name;
    dialog.scrollTop = 0;
  };
  for (const tab of tabs) tab.addEventListener("click", () => showPage(tab.dataset["tab"]!));
  showPage(tabs[0]!.dataset["tab"]!);

  const changed = () => fields.filter((f) => read(f) !== f.value);
  const leave = () => {
    dialogs.close();
    onClose();
  };
  const leaveOrAsk = async () => {
    if (changed().length === 0 || (await ask("Änderungen verwerfen?", "Verwerfen"))) leave();
  };

  cancel.addEventListener("click", () => void leaveOrAsk());
  apply.addEventListener("click", () => {
    const names: string[] = [];
    for (const field of changed()) {
      field.value = read(field);
      names.push(field.param);
      field.onApply?.(field.value);
    }
    leave();
    if (names.length === 0) return;
    onApply(Object.fromEntries(fields.map((f) => [f.param, f.value])), names);
  });

  return {
    open() {
      for (const field of fields) write(field, field.value);
      onOpen();
      dialogs.open({ dialog, back: () => void leaveOrAsk() });
    },
    get hasChanges() {
      return changed().length > 0;
    },
  };
}
