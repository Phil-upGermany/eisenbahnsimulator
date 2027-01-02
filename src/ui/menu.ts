/**
 * Menü: Änderungen gelten und werden gespeichert erst bei „Übernehmen“. Wer
 * ohne Übernehmen schließt, wird vorher gefragt.
 */
import type { MenuCommand } from "../input/commands";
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
  /** Enthält Knöpfe mit `data-tab` und dazu Seiten mit `data-page`. */
  dialog: HTMLDialogElement;
  question: HTMLDialogElement;
  open: HTMLButtonElement;
  apply: HTMLButtonElement;
  cancel: HTMLButtonElement;
  discard: HTMLButtonElement;
  keep: HTMLButtonElement;
}

const isCheckbox = (control: Element): control is HTMLInputElement =>
  control instanceof HTMLInputElement && control.type === "checkbox";
const isSlider = (control: Element): control is HTMLInputElement =>
  control instanceof HTMLInputElement && control.type === "range";

function read({ control }: Field): string {
  if (isCheckbox(control)) return control.checked ? "" : "aus";
  return control.value;
}

function write({ control }: Field, value: string) {
  if (isCheckbox(control)) control.checked = value !== "aus";
  else control.value = value;
}

export function setupMenu(
  parts: Parts,
  fields: Field[],
  onReset: () => void,
  /** Speichert alle Werte dauerhaft; `false`, wenn das nicht geht. */
  save: (values: Record<string, string>) => Promise<boolean>,
  /** Nach jedem Schließen, mit oder ohne Übernehmen. */
  onClose: () => void,
) {
  const { dialog, question } = parts;
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  const pages = [...dialog.querySelectorAll<HTMLElement>("[data-page]")];
  const showPage = (name: string) => {
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset["tab"] === name));
    for (const page of pages) page.hidden = page.dataset["page"] !== name;
    dialog.scrollTop = 0;
  };
  for (const tab of tabs) tab.addEventListener("click", () => showPage(tab.dataset["tab"]!));
  showPage(tabs[0]!.dataset["tab"]!);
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
    onClose();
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

  /** Bedienung mit dem Gamepad. */
  function handle(command: MenuCommand) {
    const top = question.open ? question : dialog;
    // Was auf einer anderen Seite steht, ist nicht sichtbar und nicht wählbar.
    const items = [...top.querySelectorAll<HTMLElement>("button, select, input")].filter(
      (item) => !(item as HTMLButtonElement).disabled && item.offsetParent !== null,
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

    switch (command.type) {
      case "menuMove":
        move(command.dir);
        break;
      case "menuAdjust":
        if (!editing && isSlider(current)) {
          if (command.dir === 1) current.stepUp();
          else current.stepDown();
          current.dispatchEvent(new Event("input"));
        } else move(command.dir);
        break;
      case "menuScroll":
        top.scrollBy({ top: command.dir * 60 });
        break;
      case "menuOk":
        if (editing) stopEditing(false);
        else if (current instanceof HTMLSelectElement && items.includes(current)) {
          editing = { select: current, before: current.selectedIndex };
          current.classList.add("waehlt");
        } else if (items.includes(current)) current.click();
        break;
      case "menuBack":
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
