/** Kleine Helfer für die Bedienoberfläche. */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Schreibt nur, wenn sich der Wert geändert hat (spart Arbeit in jedem Bild). */
export function writer(apply: (value: string) => void) {
  let last: string | undefined;
  return (value: string) => {
    if (value === last) return;
    last = value;
    apply(value);
  };
}

export const textWriter = (node: Element) => writer((v) => (node.textContent = v));
