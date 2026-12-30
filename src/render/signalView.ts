/** Signale am Gleis. Einheiten im Bild: Meter. */
import { Container, Graphics } from "pixi.js";
import { elevationAtM } from "../sim/track";
import type { Signal, SignalState } from "../sim/signals";
import type { GradeSection } from "../sim/types";

const DARK = 0x1d2025;
const OFF = 0x3a3f47;
const RED = 0xff3b2a;
const GREEN = 0x39e07a;
const YELLOW = 0xffc21a;

/** Hauptsignal: oben Grün, unten Rot, mit weiß-rot-weißem Mastschild. */
export function drawMain(g: Graphics, stop: boolean) {
  g.rect(-0.12, -5.4, 0.24, 5.4).fill(0x8d939b);
  g.rect(-0.3, -2.6, 0.6, 1.2).fill(0xffffff);
  g.rect(-0.3, -2.2, 0.6, 0.4).fill(0xc41e24);
  g.roundRect(-0.6, -7.4, 1.2, 2.1, 0.3).fill(DARK);
  g.circle(0, -6.8, 0.36).fill(stop ? OFF : GREEN);
  g.circle(0, -5.9, 0.36).fill(stop ? RED : OFF);
}

/** Vorsignal: Tafel mit zwei schrägen Lichtern, darunter die Kreuztafel. */
export function drawDistant(g: Graphics, stop: boolean) {
  g.rect(-0.1, -3.6, 0.2, 3.6).fill(0x8d939b);
  g.roundRect(-0.8, -5.1, 1.6, 1.6, 0.25).fill(DARK);
  const colour = stop ? YELLOW : GREEN;
  g.circle(-0.35, -3.95, 0.3).fill(colour);
  g.circle(0.35, -4.65, 0.3).fill(colour);
  g.rect(-0.5, -2.6, 1, 1.4).fill(0xffffff);
  g.moveTo(-0.5, -2.6).lineTo(0.5, -1.2).moveTo(0.5, -2.6).lineTo(-0.5, -1.2);
  g.stroke({ width: 0.18, color: DARK });
}

export function createSignalView(signals: Signal[], grades: GradeSection[]) {
  const view = new Container();
  const place = (positionM: number) => {
    const g = new Graphics();
    g.position.set(positionM, -elevationAtM(grades, positionM));
    view.addChild(g);
    return g;
  };
  const items = signals.map((signal) => ({
    main: place(signal.positionM),
    distant: signal.distantPositionM === null ? null : place(signal.distantPositionM),
    drawn: undefined as boolean | undefined,
  }));

  return {
    view,
    update(states: SignalState[]) {
      items.forEach((item, i) => {
        const { stop } = states[i]!;
        if (item.drawn === stop) return;
        item.drawn = stop;
        drawMain(item.main.clear(), stop);
        if (item.distant) drawDistant(item.distant.clear(), stop);
      });
    },
  };
}
