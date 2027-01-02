/** Lage von Bahnsteig und Gebäude eines Bahnhofs. */
import type { TrackFile } from "./schema";

type Station = TrackFile["stations"][number];

/** So weit reicht ein Bahnsteig über den Haltepunkt hinaus. */
export const PLATFORM_AHEAD_M = 10;

export const buildingPositionM = (station: Station) =>
  station.buildingPositionM ?? station.positionM - station.platformLengthM * 0.25;

export const platformSpan = ({ positionM, platformLengthM }: Station) => ({
  startM: positionM - platformLengthM,
  endM: positionM + PLATFORM_AHEAD_M,
});
