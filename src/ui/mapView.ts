/** Karte des Netzes: Strecken, Bahnhöfe, eigener Zug, fremde Züge und der Weg zum Ziel. */
import { make } from "./dom";
import { pointAt, slice, type MapPoint } from "./mapGeometry";

export interface MapSection {
  id: string;
  fromM: number;
  toM: number;
  map: MapPoint[];
}

/** Eine Stelle im Netz. */
export interface Spot {
  sectionId: string;
  positionM: number;
}

/** Bestimmt die Farbe eines Zuges, siehe `kind` in `content/consists/`. */
export type TrainKind = "fern" | "nah" | "gueter";

export interface MapState {
  own: Spot;
  trains: { id: string; name: string; consist: string; spot: Spot | null }[];
  /** Weg bis zum Ziel, abschnittsweise; in der Gegenrichtung ist `toM` der kleinere Wert. */
  route: { sectionId: string; fromM: number; toM: number }[];
  target: string | null;
}

const SVG = "http://www.w3.org/2000/svg";
function svg(tag: string, className: string, parent: Element): SVGElement {
  const node = document.createElementNS(SVG, tag);
  node.setAttribute("class", className);
  parent.appendChild(node);
  return node;
}

/** Platz für Beschriftungen am Rand, in Bildschirmpunkten. */
const MARGIN_PX = { x: 135, y: 30 };
/** So viel breiter als hoch darf die Karte gezogen werden, um flache Bildschirme zu füllen. */
const MAX_STRETCH = 2.2;
/** Ungefähre Mitte eines Bahnhofsnamens; über und unter dem Punkt stört er nicht. */
const stationLabelAt = ([x, y]: MapPoint, side: number): MapPoint =>
  side === 0 ? [x, y + 22] : [x + side * 60, y];
/** Näher beieinander würden sich die Namen zweier Züge überdecken. */
const LABEL_PX = { x: 75, y: 15 };

export function createMapView(
  root: HTMLElement,
  sections: MapSection[],
  stations: ({ name: string } & Spot)[],
  onChoose: (station: string) => void,
  onTurn: () => void,
  kindOf: (consist: string) => TrainKind,
) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const place = ({ sectionId, positionM }: Spot): MapPoint => {
    const { fromM, toM, map } = byId.get(sectionId)!;
    return pointAt(map, Math.min(Math.max((positionM - fromM) / (toM - fromM), 0), 1));
  };
  const all = sections.flatMap((s) => s.map);
  const box = {
    left: Math.min(...all.map((p) => p[0])),
    right: Math.max(...all.map((p) => p[0])),
    top: Math.min(...all.map((p) => p[1])),
    bottom: Math.max(...all.map((p) => p[1])),
  };

  const title = make("p", "titel", "Bahnhof antippen, um ihn als Ziel zu wählen");
  const turn = make("button", "wenden", "⇄ Wenden");
  turn.type = "button";
  turn.addEventListener("click", onTurn);
  const head = make("div", "kartenkopf");
  head.append(title, turn);
  const frame = make("div", "kartenbild");
  root.replaceChildren(head, frame);
  const picture = svg("svg", "", frame);
  const points = (line: MapPoint[]) => line.map((p) => p.join(",")).join(" ");
  const lines = sections.map((s) => ({ map: s.map, line: svg("polyline", "strecke", picture) }));
  const way = svg("polyline", "weg", picture);

  const marks = stations.map((station) => {
    const at = place(station);
    const group = svg("g", "bahnhof", picture);
    group.setAttribute("role", "button");
    group.setAttribute("tabindex", "0");
    group.setAttribute("aria-label", `Ziel ${station.name}`);
    const area = svg("circle", "flaeche", group);
    const dot = svg("circle", "punkt", group);
    const text = svg("text", "", group);
    text.textContent = station.name;
    const choose = () => onChoose(station.name);
    group.addEventListener("click", choose);
    group.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Enter") choose();
    });
    // Beschriftung nach außen, damit sie nicht auf den Strecken liegt.
    const dx = at[0] - (box.left + box.right) / 2;
    const down = at[1] > (box.top + box.bottom) / 2;
    const below = Math.abs(at[1] - (box.top + box.bottom) / 2) > 0.42 * (box.bottom - box.top);
    return { station, at, group, area, dot, text, side: below ? 0 : Math.sign(dx), down };
  });

  const trainMarks = new Map<string, { group: SVGElement; dot: SVGElement; text: SVGElement }>();
  const trainLayer = svg("g", "", picture);
  const own = svg("g", "eigener", picture);
  const ownDot = svg("circle", "", own);
  const ownText = svg("text", "", own);
  ownText.textContent = "Du";

  let toScreen = (p: MapPoint): MapPoint => p;
  let drawnSize = "";
  function layout() {
    const { clientWidth: w, clientHeight: h } = frame;
    if (w === 0 || h === 0 || drawnSize === `${w}x${h}`) return;
    drawnSize = `${w}x${h}`;
    const wide = Math.max(w - 2 * MARGIN_PX.x, 50) / (box.right - box.left);
    const high = Math.max(h - 2 * MARGIN_PX.y, 50) / (box.bottom - box.top);
    const [scaleX, scaleY] = [Math.min(wide, high * MAX_STRETCH), Math.min(high, wide)];
    toScreen = ([x, y]) => [
      w / 2 + (x - (box.left + box.right) / 2) * scaleX,
      h / 2 + (y - (box.top + box.bottom) / 2) * scaleY,
    ];
    picture.setAttribute("viewBox", `0 0 ${w} ${h}`);
    for (const { map, line } of lines) line.setAttribute("points", points(map.map(toScreen)));
    for (const { at, area, dot, text, side, down } of marks) {
      const [x, y] = toScreen(at);
      for (const [node, radius] of [[area, 20], [dot, 6]] as const) {
        node.setAttribute("cx", String(x));
        node.setAttribute("cy", String(y));
        node.setAttribute("r", String(radius));
      }
      text.setAttribute("text-anchor", side === 0 ? "middle" : side > 0 ? "start" : "end");
      text.setAttribute("x", String(x + side * 11));
      text.setAttribute("y", String(y + (side === 0 ? (down ? 22 : -12) : 4)));
    }
  }

  function moveMark(dot: SVGElement, text: SVGElement, [x, y]: MapPoint, radius: number) {
    dot.setAttribute("cx", String(x));
    dot.setAttribute("cy", String(y));
    dot.setAttribute("r", String(radius));
    text.setAttribute("x", String(x));
    text.setAttribute("y", String(y - radius - 5));
  }

  return {
    get isOpen() {
      return !root.hidden;
    },
    toggle() {
      root.hidden = !root.hidden;
    },
    close() {
      root.hidden = true;
    },
    update({ own: spot, trains, route, target }: MapState) {
      layout();
      const ownAt = toScreen(place(spot));
      const labels = [ownAt, ...marks.map(({ at, side }) => stationLabelAt(toScreen(at), side))];
      moveMark(ownDot, ownText, ownAt, 7);
      way.setAttribute(
        "points",
        points(
          route.flatMap(({ sectionId, fromM, toM }) => {
            const s = byId.get(sectionId)!;
            const part = (x: number) => Math.min(Math.max((x - s.fromM) / (s.toM - s.fromM), 0), 1);
            const line = slice(s.map, part(Math.min(fromM, toM)), part(Math.max(fromM, toM)));
            return (fromM > toM ? line.reverse() : line).map(toScreen);
          }),
        ),
      );
      for (const { station, group } of marks) {
        group.classList.toggle("ziel", station.name === target);
      }
      const seen = new Set<string>();
      for (const { id, name, consist, spot: at } of trains) {
        if (!at) continue;
        seen.add(id);
        let mark = trainMarks.get(id);
        if (!mark) {
          const group = svg("g", `zug ${kindOf(consist)}`, trainLayer);
          mark = { group, dot: svg("circle", "", group), text: svg("text", "", group) };
          mark.text.textContent = name.replace(/^eine? /, "");
          trainMarks.set(id, mark);
        }
        const here = toScreen(place(at));
        moveMark(mark.dot, mark.text, here, 5);
        const crowded = labels.some(
          ([x, y]) => Math.abs(x - here[0]) < LABEL_PX.x && Math.abs(y - here[1]) < LABEL_PX.y,
        );
        mark.text.style.display = crowded ? "none" : "";
        if (!crowded) labels.push(here);
      }
      for (const [id, { group }] of trainMarks) {
        if (seen.has(id)) continue;
        group.remove();
        trainMarks.delete(id);
      }
    },
  };
}
