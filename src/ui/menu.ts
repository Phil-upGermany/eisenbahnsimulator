/** Menü mit Zugauswahl, Anzeigen und Tastenübersicht. */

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

export function setupMenu(dialog: HTMLDialogElement, open: HTMLButtonElement, close: HTMLButtonElement) {
  const toggle = () => {
    if (dialog.open) dialog.close();
    else dialog.showModal();
  };
  open.addEventListener("click", toggle);
  close.addEventListener("click", toggle);
  return {
    toggle,
    get isOpen() {
      return dialog.open;
    },
  };
}
