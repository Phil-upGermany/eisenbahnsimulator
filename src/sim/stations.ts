/** Halten am Bahnsteig. */

export interface Station {
  name: string;
  /** Haltepunkt für die Zugspitze. */
  positionM: number;
  platformLengthM: number;
}

/** So weit reicht der Bahnsteig über den Haltepunkt hinaus. */
export const PLATFORM_AHEAD_M = 10;

export interface Halt {
  station: Station;
  /** Positiv = über den Haltepunkt hinaus, negativ = davor. */
  offsetM: number;
  /** Länge des Zuges, die neben dem Bahnsteig steht. */
  outsideM: number;
}

/** Die Station, an deren Bahnsteig die Zugspitze steht, falls vorhanden. */
export function haltAt(stations: Station[], frontM: number, trainLengthM: number): Halt | null {
  for (const station of stations) {
    const start = station.positionM - station.platformLengthM;
    const end = station.positionM + PLATFORM_AHEAD_M;
    if (frontM < start || frontM > end) continue;
    const inside = frontM - Math.max(frontM - trainLengthM, start);
    return {
      station,
      offsetM: frontM - station.positionM,
      outsideM: Math.max(trainLengthM - inside, 0),
    };
  }
  return null;
}

export function describeHalt({ station, offsetM, outsideM }: Halt): string {
  const metres = Math.round(Math.abs(offsetM));
  const stop = metres <= 3 ? "genau am Haltepunkt" : `${metres} m ${offsetM > 0 ? "hinter" : "vor"} dem Haltepunkt`;
  const outside = Math.round(outsideM);
  const platform = outside > 0 ? `${outside} m stehen neben dem Bahnsteig` : "ganz am Bahnsteig";
  return `Halt in ${station.name}: ${stop}, ${platform}`;
}
