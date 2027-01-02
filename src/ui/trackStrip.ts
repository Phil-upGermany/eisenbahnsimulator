/** Streckenleiste: zeigt, was in wie vielen Metern kommt. */
import type { AheadItem } from "../sim/ahead";
import { make, textWriter, writer } from "./dom";

/** Je schneller, desto weiter reicht die Leiste: rund 90 s Fahrzeit. */
export function stripRangeM(speedKmh: number): number {
  return Math.min(Math.max(speedKmh * 25, 1000), 4000);
}

export interface StripData {
  items: AheadItem[];
  rangeM: number;
  limitKmh: number | null;
  /** Nächster Haltepunkt, falls er weiter weg ist, als die Leiste reicht. */
  farStation: { name: string; distanceM: number } | null;
  /** Der Zug fährt im Bild nach links, also läuft auch die Leiste dorthin. */
  flipped: boolean;
}

export function formatDistance(distanceM: number): string {
  if (distanceM >= 1000) return `${(distanceM / 1000).toFixed(1).replace(".", ",")} km`;
  return `${Math.round(distanceM / 10) * 10} m`;
}

export function createTrackStrip(root: HTMLElement) {
  const limit = make("div", "schild");
  const line = make("div", "linie");
  const far = make("div", "fern");
  const own = make("div", "selbst");
  const end = make("div", "ende");
  line.append(own, end);
  root.replaceChildren(limit, line, far);
  const setEnd = textWriter(end);
  const setLimit = textWriter(limit);
  const setFar = textWriter(far);
  const markers: { node: HTMLElement; sign: HTMLElement; text: HTMLElement }[] = [];
  const setters: ((value: string) => void)[] = [];

  function marker(index: number) {
    while (markers.length <= index) {
      const node = make("div");
      const sign = make("b");
      const text = make("span");
      node.append(sign, text);
      line.appendChild(node);
      const entry = { node, sign, text };
      markers.push(entry);
      setters.push(
        writer((value) => {
          const [kind, left, label, distance] = value.split("|");
          node.hidden = !kind;
          if (!kind) return;
          node.className = `marke ${kind} ${value.split("|")[4] ?? ""}`;
          node.style.left = `${left}%`;
          sign.textContent = kind === "limit" ? label! : "";
          text.textContent =
            kind === "limit" || kind === "signal"
              ? distance!
              : kind === "distant"
                ? ""
                : `${label} · ${distance}`;
        }),
      );
    }
    return setters[index]!;
  }

  return {
    update({ items, rangeM, limitKmh, farStation, flipped }: StripData) {
      root.classList.toggle("gespiegelt", flipped);
      setEnd(formatDistance(Math.round(rangeM / 100) * 100));
      setLimit(limitKmh === null ? "–" : String(limitKmh));
      items.forEach((item, i) => {
        const part = item.distanceM / rangeM;
        const left = ((flipped ? 1 - part : part) * 100).toFixed(1);
        marker(i)(
          `${item.kind}|${left}|${item.label}|${formatDistance(item.distanceM)}|${item.aspect ?? ""}`,
        );
      });
      for (let i = items.length; i < setters.length; i++) setters[i]!("");
      const next = farStation && `${farStation.name} ${formatDistance(farStation.distanceM)}`;
      setFar(next ? (flipped ? `◂ ${next}` : `${next} ▸`) : "");
    },
  };
}
