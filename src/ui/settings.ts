/** Was nach „Übernehmen“ mit der Adresse passiert und ob neu geladen werden muss. */
const NEEDS_RELOAD = ["zug", "wagen", "ladung", "renderer", "strecke", "start", "ziel"];

/**
 * Sind die Werte gespeichert, verschwinden sie aus der Adresse, sonst würde diese
 * weiter vorgehen. Sonst trägt die Adresse sie bis zum nächsten Laden.
 */
export function applySettings(
  href: string,
  values: Record<string, string>,
  changed: string[],
  stored: boolean,
) {
  const url = new URL(href);
  for (const [param, value] of Object.entries(values)) {
    if (value && !stored) url.searchParams.set(param, value);
    else url.searchParams.delete(param);
  }
  return { href: url.href, reload: changed.some((param) => NEEDS_RELOAD.includes(param)) };
}
