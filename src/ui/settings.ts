/** Einstellungen stehen in der Adresse; "" bedeutet Standardwert. */
const NEEDS_RELOAD = ["zug", "wagen", "ladung", "renderer"];

export function applySettings(href: string, changes: Record<string, string>) {
  const url = new URL(href);
  for (const [param, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(param, value);
    else url.searchParams.delete(param);
  }
  const reload = Object.keys(changes).some((param) => NEEDS_RELOAD.includes(param));
  return { href: url.href, reload };
}
