/** Wegweiser: Ziel, nächste Weiche und nächstes Signal in drei kurzen Zeilen. */
import type { AheadItem } from "../sim/ahead";
import type { Turn } from "../data/route";
import { make, textWriter } from "./dom";
import { formatDistance } from "./trackStrip";

const ARROWS: Record<Turn["turn"], string> = { left: "↰", straight: "↑", right: "↱" };
/** Kleinere Überschreitungen des Haltepunkts zählen noch als Ankunft. */
const OVERRUN_M = 5;
const ASPECTS = { stop: "rot", go: "grün", unknown: "" };

export interface GuideData {
  /** `null` = ohne Ziel; `undefined` = einzelne Strecke, dort gibt es keine Ziele. */
  target: { name: string; distanceM: number } | null | undefined;
  turn: { turn: Turn["turn"]; label: string; distanceM: number } | null;
  signal: AheadItem | null;
}

export function guideTexts({ target, turn, signal }: GuideData): [string, string, string] {
  const first =
    target === undefined
      ? ""
      : target === null
        ? "Kein Ziel – auf der Karte wählen"
        : target.distanceM < -OVERRUN_M
          ? `${target.name} überfahren: ${formatDistance(-target.distanceM)} zurück`
          : `✓ Nach ${target.name} · ${formatDistance(Math.max(target.distanceM, 0))}`;
  const second = turn
    ? `${ARROWS[turn.turn]} ${turn.label} ${formatDistance(turn.distanceM)}`
    : "";
  const aspect = ASPECTS[signal?.aspect ?? "unknown"];
  const third = signal
    ? `Signal ${signal.label} ${formatDistance(signal.distanceM)}${aspect && ` (${aspect})`}`
    : "kein Signal voraus";
  return [first, second, third];
}

export function createGuide(root: HTMLElement) {
  const lines = [make("strong"), make("span"), make("span")];
  root.replaceChildren(...lines);
  const write = lines.map((line) => textWriter(line));
  return {
    update(data: GuideData) {
      guideTexts(data).forEach((text, i) => write[i]!(text));
      const aspect = data.signal?.aspect ?? "";
      if (lines[2]!.className !== aspect) lines[2]!.className = aspect;
    },
  };
}
