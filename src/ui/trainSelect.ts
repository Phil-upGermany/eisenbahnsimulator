interface Option {
  value: string;
  label: string;
}

/** Auswahlfeld, das die Seite mit dem neuen Wert in der Adresse neu lädt. */
export function setupSelect(
  select: HTMLSelectElement,
  param: string,
  options: Option[],
  selected: string,
) {
  select.replaceChildren(...options.map((o) => new Option(o.label, o.value)));
  select.value = selected;
  select.addEventListener("change", () => {
    const url = new URL(location.href);
    url.searchParams.set(param, select.value);
    location.href = url.href;
  });
}
