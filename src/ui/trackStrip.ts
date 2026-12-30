/** Streckenleiste: zeigt, was in wie vielen Metern kommt. */
import type { AheadItem } from "../sim/ahead";
import { make, textWriter, writer } from "./dom";

export const STRIP_RANGE_M = 2000;

export interface StripData {
  items: AheadItem[];
  limitKmh: number | null;
  /** Nächster Haltepunkt, falls er weiter weg ist, als die Leiste reicht. */
  farStation: { name: string; distanceM: number } | null;
}

export function formatDistance(distanceM: number): string {
  if (distanceM >= 1000) return `${(distanceM / 1000).toFixed(1).replace(".", ",")} km`;
  return `${Math.round(distanceM / 10) * 10} m`;
}

export function createTrackStrip(root: HTMLElement) {
  const limit = make("div", "schild");
  const line = make("div", "linie");
  const far = make("div", "fern");
  root.replaceChildren(limit, line, far);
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
          node.className = `marke ${kind}`;
          node.style.left = `${left}%`;
          sign.textContent = kind === "limit" ? label! : "";
          text.textContent = kind === "limit" ? distance! : `${label} · ${distance}`;
        }),
      );
    }
    return setters[index]!;
  }

  return {
    update({ items, limitKmh, farStation }: StripData) {
      setLimit(limitKmh === null ? "–" : String(limitKmh));
      items.forEach((item, i) => {
        const left = ((item.distanceM / STRIP_RANGE_M) * 100).toFixed(1);
        marker(i)(`${item.kind}|${left}|${item.label}|${formatDistance(item.distanceM)}`);
      });
      for (let i = items.length; i < setters.length; i++) setters[i]!("");
      setFar(farStation ? `${farStation.name} ${formatDistance(farStation.distanceM)} ▸` : "");
    },
  };
}
