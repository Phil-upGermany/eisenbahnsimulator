/**
 * Signale am Gleis, Einheiten im Bild: Meter. Mast und Lampen sind getrennt, denn nur die
 * Lampen liegen über allem; den Mast darf ein Zug verdecken.
 */
import type { Graphics } from "pixi.js";

const DARK = 0x1d2025;
const OFF = 0x3a3f47;
const RED = 0xff3b2a;
const GREEN = 0x39e07a;
const YELLOW = 0xffc21a;

/** Mast des Hauptsignals mit weiß-rot-weißem Mastschild. */
export function drawMainMast(g: Graphics) {
  g.rect(-0.12, -5.4, 0.24, 5.4).fill(0x8d939b);
  g.rect(-0.3, -2.6, 0.6, 1.2).fill(0xffffff);
  g.rect(-0.3, -2.2, 0.6, 0.4).fill(0xc41e24);
}

/** Eine Lampe; leuchtend mit hellem Schein, damit man sie von weitem erkennt. */
function lamp(g: Graphics, x: number, y: number, radius: number, colour: number, on: boolean) {
  if (on) g.circle(x, y, radius * 2.1).fill({ color: colour, alpha: 0.28 });
  g.circle(x, y, radius).fill(on ? colour : OFF);
  if (on) g.circle(x - radius * 0.25, y - radius * 0.25, radius * 0.35).fill({ color: 0xffffff, alpha: 0.7 });
}

/** Hauptsignal: oben Grün, unten Rot. */
export function drawMainLamps(g: Graphics, stop: boolean) {
  g.roundRect(-0.6, -7.4, 1.2, 2.1, 0.3).fill(DARK);
  lamp(g, 0, -6.8, 0.36, GREEN, !stop);
  lamp(g, 0, -5.9, 0.36, RED, stop);
}

/** Mast des Vorsignals mit der Kreuztafel. */
export function drawDistantMast(g: Graphics) {
  g.rect(-0.1, -4.4, 0.2, 4.4).fill(0x8d939b);
  g.rect(-0.5, -2.6, 1, 1.4).fill(0xffffff);
  g.moveTo(-0.5, -2.6).lineTo(0.5, -1.2).moveTo(0.5, -2.6).lineTo(-0.5, -1.2);
  g.stroke({ width: 0.18, color: DARK });
}

/** Vorsignal: Tafel mit zwei schrägen Lichtern, gelb vor einem roten Hauptsignal. */
export function drawDistantLamps(g: Graphics, stop: boolean) {
  g.roundRect(-1, -6.3, 2, 2, 0.3).fill(DARK);
  const colour = stop ? YELLOW : GREEN;
  lamp(g, -0.45, -4.85, 0.38, colour, true);
  lamp(g, 0.45, -5.75, 0.38, colour, true);
}
