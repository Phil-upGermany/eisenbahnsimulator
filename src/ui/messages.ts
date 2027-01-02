/** Kurze Meldung oben im Bild. */
export type Say = (text: string, warning?: boolean, seconds?: number) => void;

export function createMessages(hint: HTMLElement) {
  let timer = 0;
  const hide = () => {
    clearTimeout(timer);
    hint.hidden = true;
  };
  const say: Say = (text, warning = false, seconds = 4) => {
    // Eine sichtbare Warnung wird nicht von gewöhnlichen Meldungen verdrängt.
    if (!warning && !hint.hidden && hint.classList.contains("warnung")) return;
    hint.textContent = text;
    hint.classList.toggle("warnung", warning);
    hint.hidden = false;
    // Neu eingeblendet liegt die Meldung auch über einem offenen Menü.
    if (hint.matches(":popover-open")) hint.hidePopover();
    hint.showPopover();
    clearTimeout(timer);
    timer = window.setTimeout(hide, seconds * 1000);
  };
  return { say, hide };
}
