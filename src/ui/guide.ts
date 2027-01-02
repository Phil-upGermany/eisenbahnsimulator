/** Wegweiser: Ziel, nächste Weiche und nächstes Signal in drei kurzen Zeilen. */
import type { AheadItem } from "../sim/ahead";
import type { Turn } from "../data/route";
import { make, textWriter } from "./dom";
import { formatDistance } from "./trackStrip";

const ARROWS: Record<Turn["turn"], string> = { left: "↰", straight: "↑", right: "↱" };
/** Kleinere Überschreitungen des Haltepunkts zählen noch als Ankunft. */
const OVERRUN_M = 5;
const ASPECTS = { stop: "rot", go: "grün", unknown: "" };
const DISTANT_ASPECTS = { stop: "gelb", go: "grün", unknown: "" };

export interface GuideData {
  target: { name: string; distanceM: number } | null;
  turn: { turn: Turn["turn"]; label: string; distanceM: number } | null;
  signal: AheadItem | null;
  /** Nächstes Vorsignal. */
  distant: AheadItem | null;
}

/** Ist das Vorsignal noch nicht erreicht, zählt zuerst dieses. */
const nextSignal = ({ signal, distant }: GuideData) =>
  distant && (!signal || distant.distanceM < signal.distanceM) ? distant : signal;

export function guideTexts(data: GuideData): [string, string, string] {
  const { target, turn } = data;
  const signal = nextSignal(data);
  const first =
    target === null
      ? "Kein Ziel – auf der Karte wählen"
      : target.distanceM < -OVERRUN_M
          ? `${target.name} überfahren: ${formatDistance(-target.distanceM)} zurück`
          : `✓ Nach ${target.name} · ${formatDistance(Math.max(target.distanceM, 0))}`;
  const second = turn
    ? `${ARROWS[turn.turn]} ${turn.label} ${formatDistance(turn.distanceM)}`
    : "";
  const isDistant = signal?.kind === "distant";
  const aspect = (isDistant ? DISTANT_ASPECTS : ASPECTS)[signal?.aspect ?? "unknown"];
  const third = signal
    ? `${isDistant ? "Vorsignal" : "Signal"} ${signal.label} ${formatDistance(signal.distanceM)}${aspect && ` (${aspect})`}`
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
      const signal = nextSignal(data);
      const aspect = signal?.aspect ?? "";
      const name = signal?.kind === "distant" && aspect === "stop" ? "warn" : aspect;
      if (lines[2]!.className !== name) lines[2]!.className = name;
    },
  };
}
