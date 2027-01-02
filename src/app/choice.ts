/** Liest den gewünschten Zug aus Adresse und Einstellungen. */
import {
  parsePartsCode,
  problemsOf,
  resolveParts,
  type Catalog,
  type Part,
} from "../data/formation";

/** Der Zug, mit dem ein neuer Spieler anfängt. */
export const DEFAULT_TRAIN: Part[] = [{ trainId: "talent2-442-2" }];

/** Bis Version 1 standen Lok, Wagenart, Wagenzahl und Ladung einzeln da, z. B. `zug=vectron-193:sgns-60&wagen=20`. */
function oldParts(code: string, params: URLSearchParams): Part[] {
  const [trainId, wagonId = "eaos-5334"] = code.split(":");
  const count = Number(params.get("wagen") ?? 0);
  return [
    { trainId: trainId! },
    ...(count > 0 ? [{ wagonId, count, loaded: params.get("ladung") === "beladen" }] : []),
  ];
}

/** Unbekanntes und Unerlaubtes wird zum Standardzug. */
export function readParts(params: URLSearchParams, catalog: Catalog): Part[] {
  const code = params.get("zug");
  if (!code) return DEFAULT_TRAIN;
  const isOld = !code.includes(",") && (code.includes(":") || params.has("wagen"));
  const parts = isOld ? oldParts(code, params) : parsePartsCode(code);
  try {
    return problemsOf(resolveParts(parts, catalog)).length === 0 ? parts : DEFAULT_TRAIN;
  } catch {
    return DEFAULT_TRAIN;
  }
}
