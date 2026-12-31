/** Rechnungen für die Karte: Lage im Abschnitt → Punkt auf dem gezeichneten Linienzug. */

export type MapPoint = readonly [x: number, y: number];

const length = (a: MapPoint, b: MapPoint) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Teil eines Linienzugs zwischen zwei Anteilen (0 bis 1) seiner Länge. */
export function slice(line: readonly MapPoint[], from: number, to: number): MapPoint[] {
  const total = line.slice(1).reduce((sum, p, i) => sum + length(line[i]!, p), 0);
  const [fromL, toL] = [from * total, to * total];
  const points: MapPoint[] = [];
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const part = length(a, b);
    const at = (wanted: number): MapPoint => {
      const t = part === 0 ? 0 : (wanted - walked) / part;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    const isLast = i === line.length - 1;
    if (points.length === 0 && (fromL <= walked + part || isLast)) points.push(at(fromL));
    if (points.length > 0) {
      if (toL <= walked + part || isLast) {
        points.push(at(toL));
        return points;
      }
      points.push(b);
    }
    walked += part;
  }
  return points;
}

export const pointAt = (line: readonly MapPoint[], part: number): MapPoint =>
  slice(line, part, part)[0]!;
