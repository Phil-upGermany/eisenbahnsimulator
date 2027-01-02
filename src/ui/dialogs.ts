/**
 * Alle Menüs als Stapel von Bildschirmen: „Zurück“ führt immer zum vorigen. Hier sitzt auch
 * die Bedienung mit dem Gamepad, die für jeden Bildschirm gleich ist.
 */
import type { MenuCommand } from "../input/commands";

export interface Screen {
  dialog: HTMLDialogElement;
  /** Escape, ☰, B (○) und die Zurück-Geste am Handy. */
  back: () => void;
  /** Liegt über dem vorigen Bildschirm, statt ihn zu ersetzen. */
  over?: boolean;
}

/** Zeigt an, dass ohne Maus und Finger bedient wird; nur dann ist die Auswahl umrandet. */
const KEYS_CLASS = "mit-tasten";

const isSlider = (control: Element): control is HTMLInputElement =>
  control instanceof HTMLInputElement && control.type === "range";

export function createDialogs() {
  let stack: { screen: Screen; focus: HTMLElement | null }[] = [];
  let hidden = false;
  const known = new WeakSet<HTMLDialogElement>();
  /** Auswahlfeld, das gerade mit dem Gamepad verstellt wird. */
  let editing: { select: HTMLSelectElement; before: number } | null = null;

  const top = () => stack[stack.length - 1];
  const back = () => top()?.screen.back();

  function stopEditing(restore: boolean) {
    if (!editing) return;
    if (restore) editing.select.selectedIndex = editing.before;
    editing.select.classList.remove("waehlt");
    editing.select.dispatchEvent(new Event("change"));
    editing = null;
  }

  function prepare({ dialog }: Screen) {
    if (known.has(dialog)) return;
    known.add(dialog);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      back();
    });
    // Die Zurück-Geste kann ein Browser auch erzwingen; dann ist der Bildschirm schon zu.
    dialog.addEventListener("close", () => {
      if (hidden || dialog.open || top()?.screen.dialog !== dialog) return;
      dialog.showModal();
      back();
    });
  }

  function open(screen: Screen) {
    prepare(screen);
    const previous = top();
    if (previous) {
      previous.focus = document.activeElement as HTMLElement;
      if (!screen.over) previous.screen.dialog.close();
    }
    stack.push({ screen, focus: null });
    screen.dialog.showModal();
    screen.dialog.scrollTop = 0;
  }

  /** Schließt den obersten Bildschirm und zeigt den darunter wieder. */
  function close() {
    stopEditing(true);
    const closing = stack.pop();
    closing?.screen.dialog.close();
    const previous = top();
    if (!previous) return;
    if (!previous.screen.dialog.open) previous.screen.dialog.showModal();
    previous.focus?.focus();
  }

  function closeAll() {
    stopEditing(true);
    const all = stack;
    stack = [];
    for (const { screen } of all) screen.dialog.close();
  }

  function handle(command: MenuCommand) {
    const current = top();
    if (!current || hidden) return;
    document.body.classList.add(KEYS_CLASS);
    const { dialog } = current.screen;
    // Was auf einer anderen Seite steht, ist nicht sichtbar und nicht wählbar.
    const items = [
      ...dialog.querySelectorAll<HTMLElement>("button, select, input, textarea"),
    ].filter((item) => !(item as HTMLButtonElement).disabled && item.offsetParent !== null);
    const focused = document.activeElement as HTMLElement;
    const move = (by: number) => {
      if (editing) {
        const { select } = editing;
        // Gesperrte Einträge („kommt noch“) überspringen.
        let next = select.selectedIndex + by;
        while (select.options[next]?.disabled) next += by;
        if (select.options[next]) select.selectedIndex = next;
        return;
      }
      const index = items.indexOf(focused);
      const next = index < 0 ? 0 : (index + by + items.length) % items.length;
      items[next]?.focus();
    };

    switch (command.type) {
      case "menuMove":
        move(command.dir);
        break;
      case "menuAdjust":
        if (!editing && isSlider(focused)) {
          if (command.dir === 1) focused.stepUp();
          else focused.stepDown();
          focused.dispatchEvent(new Event("input"));
        } else move(command.dir);
        break;
      case "menuScroll":
        dialog.scrollBy({ top: command.dir * 60 });
        break;
      case "menuOk":
        if (editing) stopEditing(false);
        else if (focused instanceof HTMLSelectElement && items.includes(focused)) {
          editing = { select: focused, before: focused.selectedIndex };
          focused.classList.add("waehlt");
        } else if (items.includes(focused)) focused.click();
        break;
      case "menuBack":
        if (editing) stopEditing(true);
        else back();
    }
  }

  addEventListener("keydown", () => document.body.classList.add(KEYS_CLASS), true);
  addEventListener("pointerdown", () => document.body.classList.remove(KEYS_CLASS), true);

  return {
    open,
    close,
    closeAll,
    back,
    handle,
    /** Blendet alles kurz aus (z. B. für die Bildmessung) … */
    hide() {
      stopEditing(true);
      hidden = true;
      for (const { screen } of stack) screen.dialog.close();
    },
    /** … und wieder ein. */
    restore() {
      hidden = false;
      // Zu sehen sind der oberste ganze Bildschirm und was darüber liegt.
      const at = stack.reduce((found, { screen }, i) => (screen.over ? found : i), 0);
      for (const { screen } of stack.slice(at)) screen.dialog.showModal();
    },
    get isOpen() {
      return stack.length > 0 && !hidden;
    },
    isShowing: (dialog: HTMLDialogElement) => top()?.screen.dialog === dialog && !hidden,
  };
}

export type Dialogs = ReturnType<typeof createDialogs>;

/** Rückfrage mit zwei Knöpfen. */
export function createQuestion(dialogs: Dialogs, dialog: HTMLDialogElement) {
  const text = dialog.querySelector("p")!;
  const [no, yes] = [...dialog.querySelectorAll("button")] as [HTMLButtonElement, HTMLButtonElement];
  return (question: string, yesLabel: string, noLabel = "Zurück") =>
    new Promise<boolean>((resolve) => {
      const answer = (result: boolean) => {
        dialogs.close();
        resolve(result);
      };
      text.textContent = question;
      yes.textContent = yesLabel;
      no.textContent = noLabel;
      yes.onclick = () => answer(true);
      no.onclick = () => answer(false);
      dialogs.open({ dialog, back: () => answer(false), over: true });
    });
}

export type Ask = ReturnType<typeof createQuestion>;
