interface Option {
  value: string;
  label: string;
}

export function fillSelect(select: HTMLSelectElement, options: Option[]) {
  select.replaceChildren(...options.map((o) => new Option(o.label, o.value)));
}
