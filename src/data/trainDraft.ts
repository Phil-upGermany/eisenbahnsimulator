/** Ein Zug, während man ihn zusammenstellt: Loks vorn und hinten, dazwischen Wagengruppen. */
import { problemsOf, resolveParts, type Catalog, type Part } from "./formation";

export type WagonGroup = Extract<Part, { wagonId: string }>;

export interface Draft {
  unitId: string;
  /** Loks an der Spitze oder gekuppelte Triebzüge. */
  front: number;
  rear: number;
  groups: WagonGroup[];
}

export function draftOf(parts: Part[]): Draft {
  const first = parts[0]!;
  const firstWagon = parts.findIndex((p) => "wagonId" in p);
  const groups = parts.filter((p): p is WagonGroup => "wagonId" in p);
  const units = parts.length - groups.length;
  const front = firstWagon < 0 ? units : firstWagon;
  return {
    unitId: "trainId" in first ? first.trainId : "",
    front,
    rear: units - front,
    groups,
  };
}

export const partsOf = ({ unitId, front, rear, groups }: Draft): Part[] => [
  ...Array.from({ length: front }, () => ({ trainId: unitId })),
  ...groups,
  ...Array.from({ length: rear }, () => ({ trainId: unitId })),
];

export const isAllowed = (draft: Draft, catalog: Catalog) =>
  problemsOf(resolveParts(partsOf(draft), catalog)).length === 0;

/** Anderes Triebfahrzeug. Ein Triebzug fährt ohne Wagen, eine Lok behält sie. */
export function withUnit(draft: Draft, unitId: string, { units }: Catalog): Draft {
  const isMultiple = (id: string) => units.find((u) => u.id === id)!.kind === "multipleUnit";
  return isMultiple(unitId) || isMultiple(draft.unitId)
    ? { unitId, front: 1, rear: 0, groups: [] }
    : { ...draft, unitId };
}

/** Hängt Wagen an; wird der Zug mit `count` zu lang, dann nur einen. */
export function withWagons(draft: Draft, wagonId: string, count: number, catalog: Catalog): Draft {
  const add = (n: number): Draft => {
    const last = draft.groups[draft.groups.length - 1];
    const groups =
      last?.wagonId === wagonId
        ? [...draft.groups.slice(0, -1), { ...last, count: last.count + n }]
        : [...draft.groups, { wagonId, count: n, loaded: true }];
    return { ...draft, groups };
  };
  const many = add(count);
  return isAllowed(many, catalog) ? many : add(1);
}

/** Ändert eine Gruppe; ohne Wagen verschwindet sie. */
export function withGroup(draft: Draft, at: number, change: Partial<WagonGroup>): Draft {
  return {
    ...draft,
    groups: draft.groups
      .map((group, i) => (i === at ? { ...group, ...change } : group))
      .filter((group) => group.count > 0),
  };
}

/** Schiebt eine Gruppe um einen Platz nach vorn (-1) oder hinten (1). */
export function moveGroup(draft: Draft, at: number, by: 1 | -1): Draft {
  const groups = [...draft.groups];
  const [group] = groups.splice(at, 1);
  groups.splice(at + by, 0, group!);
  return { ...draft, groups };
}
