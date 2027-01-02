/** Spielstände: laden, löschen, weitergeben und von anderen Geräten einfügen. */
import { decodeSave, encodeSave, freeSlot, type Save, type Slots } from "../storage/saves";
import type { Ask, Dialogs } from "./dialogs";
import { make } from "./dom";

const MODES = { arcade: "Arcade", karriere: "Karriere" };

/** Spielzeit, z. B. „12 min“ oder „1:05 h“. */
export function formatPlayed(playedS: number): string {
  const minutes = Math.floor(playedS / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} h`;
}

const savedAt = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

/** Von wo nach wo ein Spielstand unterwegs ist. */
export const describeWay = ({ journey, lastStation }: Save) =>
  journey.target ? `${lastStation} → ${journey.target.name}` : `zuletzt ${lastStation}`;

/** Was ein Spielstand über sich verrät, in zwei Zeilen. */
export function describeSave(save: Save, trainName: string): [string, string] {
  const { playedS, drivenM } = save;
  return [
    `${MODES[save.mode]} · ${trainName} · ${describeWay(save)}`,
    `${formatPlayed(playedS)} gespielt · ${Math.round(drivenM / 1000)} km · ${savedAt.format(new Date(save.savedAt))}`,
  ];
}

const element = <T extends HTMLElement>(root: HTMLElement, name: string) =>
  root.querySelector<T>(`[data-teil="${name}"]`)!;

interface Hooks {
  ask: Ask;
  trainName: (save: Save) => string;
  slots: () => Slots;
  onLoad: (slot: number) => void;
  onDelete: (slot: number) => Promise<void>;
  /** Legt einen eingefügten Spielstand ab; `false`, wenn das nicht geht. */
  onImport: (slot: number, save: Save) => Promise<boolean>;
}

export function createSavesView(
  dialogs: Dialogs,
  list: HTMLDialogElement,
  share: HTMLDialogElement,
  insert: HTMLDialogElement,
  { ask, trainName, slots, onLoad, onDelete, onImport }: Hooks,
) {
  const rows = element(list, "liste");
  const insertOpen = element<HTMLButtonElement>(list, "einfuegen");

  const button = (text: string, onClick: () => void, label: string, className = "") => {
    const node = make("button", className, text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.addEventListener("click", onClick);
    return node;
  };

  function render() {
    insertOpen.disabled = freeSlot(slots()) === null;
    rows.replaceChildren(
      ...slots().map((save, slot) => {
        const row = make("div", save ? "stand" : "stand leer");
        const text = make("div", "text");
        row.append(make("span", "nr", String(slot + 1)), text);
        if (!save) {
          text.append("leer");
          return row;
        }
        const [first, second] = describeSave(save, trainName(save));
        text.append(make("strong", "", save.name), make("small", "", first), make("small", "", second));
        row.append(
          button("Laden", () => onLoad(slot), `${save.name} laden`, "haupt"),
          button("Weitergeben", () => void openShare(save), `${save.name} weitergeben`),
          button("Löschen", () => void remove(slot, save), `${save.name} löschen`),
        );
        return row;
      }),
    );
  }

  async function remove(slot: number, save: Save) {
    const question = `„${save.name}“ wirklich löschen? Das lässt sich nicht rückgängig machen.`;
    if (!(await ask(question, "Löschen"))) return;
    await onDelete(slot);
    render();
  }

  // ---------- Weitergeben ----------
  const code = element<HTMLTextAreaElement>(share, "code");
  const shared = element(share, "meldung");
  let fileName = "";
  async function openShare(save: Save) {
    shared.textContent = "";
    fileName = `${save.name.replace(/[^\p{L}\p{N} _-]/gu, "")}.ebs.txt`;
    code.value = await encodeSave(save);
    dialogs.open({ dialog: share, back: dialogs.close });
  }
  element(share, "kopieren").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.value);
      shared.textContent = "Kopiert. Auf dem anderen Gerät unter „Spiel laden“ einfügen.";
    } catch {
      code.select();
      shared.textContent = "Der Code ist markiert. Bitte von Hand kopieren.";
    }
  });
  element(share, "datei").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([code.value], { type: "text/plain" }));
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    shared.textContent = `Als Datei „${fileName}“ gesichert.`;
  });
  element(share, "zurueck").addEventListener("click", dialogs.close);

  // ---------- Einfügen ----------
  const pasted = element<HTMLTextAreaElement>(insert, "code");
  const file = element<HTMLInputElement>(insert, "datei");
  const inserted = element(insert, "meldung");
  insertOpen.addEventListener("click", () => {
    pasted.value = inserted.textContent = file.value = "";
    dialogs.open({ dialog: insert, back: dialogs.close });
  });
  file.addEventListener("change", async () => {
    const chosen = file.files?.[0];
    // Ein echter Code ist wenige Kilobyte groß.
    if (chosen) pasted.value = await chosen.slice(0, 2_000_000).text();
  });
  element(insert, "zwischenablage").addEventListener("click", async () => {
    try {
      pasted.value = await navigator.clipboard.readText();
      inserted.textContent = "";
    } catch {
      inserted.textContent = "Der Browser erlaubt das nicht. Bitte von Hand ins Feld einfügen.";
    }
  });
  element(insert, "uebernehmen").addEventListener("click", async () => {
    const slot = freeSlot(slots());
    if (slot === null) return;
    try {
      const save = await decodeSave(pasted.value);
      if (!(await onImport(slot, save))) throw new Error("Der Browser lässt kein Speichern zu.");
      render();
      dialogs.close();
    } catch (error) {
      inserted.textContent = (error as Error).message;
    }
  });
  element(insert, "zurueck").addEventListener("click", dialogs.close);
  element(list, "zurueck").addEventListener("click", dialogs.close);

  return {
    open() {
      render();
      dialogs.open({ dialog: list, back: dialogs.close });
    },
  };
}
