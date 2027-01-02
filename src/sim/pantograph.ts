/** Stromabnehmer: 0 = liegt auf dem Dach, 1 = am Fahrdraht. Zeiten sind frei gewählt. */
const RAISE_S = 5;
const LOWER_S = 3;

export function stepPantograph(level: number, wantedUp: boolean, dtS: number): number {
  return wantedUp ? Math.min(level + dtS / RAISE_S, 1) : Math.max(level - dtS / LOWER_S, 0);
}

/** Nur ganz oben fließt Strom. */
export const hasPower = (level: number) => level >= 1;
