/** Kessel-, Autotransport-, Schüttgut- und Rungenwagen, eigene Zeichnung ohne Logos. */
import { bogie, bothEnds, box, buffer, DARK, disc, FRAME, GLASS, shape, STEEL, type Ctx } from "./parts";

/** Kesselwagen mit Laufsteg, Domdeckel und Gefahrguttafel. */
export function tank(ctx: Ctx, w: number, h: number) {
  const deck = h - 20;
  const top = deck - 46;
  const [from, to] = [9, w - 9];
  const shell = ctx.createLinearGradient(0, top, 0, deck);
  shell.addColorStop(0, "#f2f3f4");
  shell.addColorStop(0.3, "#d5d8dc");
  shell.addColorStop(0.75, "#9da3ab");
  shell.addColorStop(1, "#6b727b");
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.moveTo(from + 12, top);
  ctx.lineTo(to - 12, top);
  ctx.quadraticCurveTo(to, top + 4, to, (top + deck) / 2);
  ctx.quadraticCurveTo(to, deck - 4, to - 12, deck);
  ctx.lineTo(from + 12, deck);
  ctx.quadraticCurveTo(from, deck - 4, from, (top + deck) / 2);
  ctx.quadraticCurveTo(from, top + 4, from + 12, top);
  ctx.fill();
  // Spannbänder
  for (let x = from + 30; x < to - 20; x += 44) box(ctx, "#8a9098", x, top + 1, 2, 44);
  // Laufsteg mit Geländer und Dom
  box(ctx, FRAME, from + 24, top - 3, to - from - 48, 2);
  for (let x = from + 26; x < to - 24; x += 30) box(ctx, STEEL, x, top - 9, 1, 7);
  box(ctx, STEEL, from + 24, top - 9, to - from - 48, 1);
  box(ctx, "#7d848d", w / 2 - 9, top - 7, 18, 7);
  box(ctx, "#a9afb7", w / 2 - 7, top - 9, 14, 2);
  // Leiter
  for (const x of [w / 2 + 16, w / 2 + 25]) box(ctx, DARK, x, top - 3, 1, 48);
  for (let y = top + 3; y < deck; y += 6) box(ctx, DARK, w / 2 + 16, y, 10, 1);
  // Gefahrguttafel und Anschriften
  box(ctx, DARK, w * 0.24, top + 17, 20, 13);
  box(ctx, "#f08a1c", w * 0.24 + 1, top + 18, 18, 11);
  box(ctx, DARK, w * 0.24 + 1, top + 23, 18, 1);
  box(ctx, "#4c535c", w * 0.24 + 28, top + 19, 24, 2);
  box(ctx, "#4c535c", w * 0.24 + 28, top + 24, 16, 2);
  box(ctx, "#3a4048", 5, deck, w - 10, 4);
  box(ctx, FRAME, w / 2 - 12, deck + 4, 24, 6);
  bothEnds(ctx, w, () => {
    shape(ctx, "#3a4048", [[w - 46, deck], [w - 20, deck], [w - 26, deck - 10], [w - 40, deck - 10]]);
    buffer(ctx, w, deck + 1);
    bogie(ctx, w - 42, h, 14, 7.5);
  });
}

const CAR_COLORS = ["#c8322b", "#e9ebed", "#2f5f8f", "#31363d", "#a9afb7", "#3f7a5a", "#d9a021"];

/** Ein Auto von der Seite; `bottom` ist die Fahrbahn. */
function car(ctx: Ctx, x: number, bottom: number, w: number, color: string) {
  const roof = bottom - 22;
  shape(ctx, color, [
    [x + 1, bottom - 5], [x + 2, bottom - 12], [x + w * 0.2, bottom - 14], [x + w * 0.34, roof],
    [x + w * 0.72, roof], [x + w * 0.88, bottom - 14], [x + w - 1, bottom - 12], [x + w - 1, bottom - 5],
  ]);
  shape(ctx, GLASS, [
    [x + w * 0.27, bottom - 14], [x + w * 0.37, roof + 2], [x + w * 0.7, roof + 2], [x + w * 0.81, bottom - 14],
  ]);
  box(ctx, color, x + w * 0.52, roof, 2, 9);
  box(ctx, "#fff3b0", x + w - 4, bottom - 11, 3, 2);
  box(ctx, "#8f1d13", x + 1, bottom - 11, 2, 2);
  for (const wheel of [x + w * 0.2, x + w * 0.8]) {
    disc(ctx, "#15171a", wheel, bottom - 4, 4.5);
    disc(ctx, "#9aa0a8", wheel, bottom - 4, 2);
  }
}

/** Doppelstöckiger Autotransportwagen aus zwei Hälften mit je zwei Achsen. */
export function carCarrier(ctx: Ctx, w: number, h: number, loaded: boolean) {
  const lower = h - 15;
  const upper = lower - 28;
  if (loaded) {
    const perDeck = 6;
    const step = (w - 20) / perDeck;
    for (let i = 0; i < perDeck; i++) {
      const x = 12 + i * step;
      car(ctx, x, lower, step - 6, CAR_COLORS[(i * 2) % CAR_COLORS.length]!);
      car(ctx, x, upper, step - 6, CAR_COLORS[(i * 3 + 1) % CAR_COLORS.length]!);
    }
  }
  for (const deck of [upper, lower]) {
    box(ctx, "#3f5f86", 6, deck, w - 12, 4);
    box(ctx, "#6a8bb3", 6, deck, w - 12, 1);
  }
  // Stützen und Geländer
  for (let i = 0; i <= 8; i++) {
    const x = 8 + (i * (w - 20)) / 8;
    box(ctx, "#2e4868", x, upper, 4, lower - upper);
  }
  for (let x = 30; x < w - 20; x += 62) box(ctx, "#2e4868", x, upper - 8, 1, 8);
  box(ctx, "#2e4868", 10, upper - 8, w - 20, 1);
  // Gelenk in der Mitte
  box(ctx, DARK, w / 2 - 2, upper, 4, lower - upper + 6);
  box(ctx, "#e6e1da", 40, lower + 1, 14, 2);
  for (const axle of [0.1, 0.42, 0.58, 0.9]) {
    box(ctx, DARK, w * axle - 11, lower + 2, 22, 4);
    disc(ctx, "#121316", w * axle, h - 7, 7);
    disc(ctx, "#3a3e45", w * axle, h - 7, 5);
    box(ctx, STEEL, w * axle - 1, h - 9, 3, 3);
  }
  bothEnds(ctx, w, () => buffer(ctx, w, h - 21));
}

/** Schüttgutwagen: oben breiter Kasten, unten schräge Rutschen. */
export function hopper(ctx: Ctx, w: number, h: number, loaded: boolean) {
  const top = h - 62;
  const bend = h - 40;
  const deck = h - 20;
  if (loaded) {
    shape(ctx, "#8d8472", [
      [10, top + 2], [w * 0.16, top - 6], [w * 0.3, top - 11], [w * 0.45, top - 6], [w * 0.6, top - 12],
      [w * 0.78, top - 8], [w - 10, top + 2],
    ]);
    for (let i = 0; i < 22; i++) {
      const t = 0.08 + ((i * 0.618) % 1) * 0.84;
      box(ctx, i % 2 ? "#a79d89" : "#6f6757", t * w, top - 2 - (i % 4), 3, 2);
    }
  }
  box(ctx, "#5e7f94", 8, top, w - 16, bend - top);
  shape(ctx, "#4a6678", [[8, bend], [w - 8, bend], [w - 44, deck], [44, deck]]);
  // Auslaufschieber
  box(ctx, "#35495a", w / 2 - 30, deck - 7, 60, 9);
  box(ctx, "#7f9fb3", 8, top, w - 16, 2);
  box(ctx, "#35495a", 8, bend - 1, w - 16, 1);
  for (let i = 0; i <= 6; i++) {
    const x = 8 + (i * (w - 20)) / 6;
    box(ctx, "#486274", x, top, 4, bend - top);
    box(ctx, "#7f9fb3", x, top + 2, 1, bend - top - 3);
  }
  box(ctx, "#e6e1da", 30, bend - 9, 14, 2);
  box(ctx, "#e6e1da", 30, bend - 5, 9, 1);
  box(ctx, DARK, 5, deck, w - 10, 4);
  bothEnds(ctx, w, () => {
    // Bühne und Stützen am Ende
    box(ctx, FRAME, w - 12, bend, 2, deck - bend);
    buffer(ctx, w, deck + 1);
    bogie(ctx, w - 36, h, 13, 7.5);
  });
}

const BARK = ["#7a5636", "#8c6541", "#6a492d", "#94704b"];

/** Rungenwagen; beladen mit drei Stapeln Baumstämmen. */
export function logs(ctx: Ctx, w: number, h: number, loaded: boolean) {
  const deck = h - 20;
  const posts = 8;
  const postAt = (i: number) => 18 + (i * (w - 40)) / (posts - 1);
  if (loaded) {
    const rows = 7;
    const bundles = [[0, 2], [3, 4], [5, 7]] as const;
    for (const [a, b] of bundles) {
      const [from, to] = [postAt(a) - 9, postAt(b) + 13];
      for (let row = 0; row < rows; row++) {
        // Stämme sind verschieden lang und liegen leicht versetzt.
        const shift = ((row * 7 + a * 5) % 9) - 4;
        const y = deck - 5 - row * 5;
        box(ctx, BARK[(row + a) % BARK.length]!, from + Math.max(shift, 0), y, to - from - Math.abs(shift), 5);
        box(ctx, "#a98a62", from + Math.max(shift, 0), y, to - from - Math.abs(shift), 1);
        box(ctx, "#e0c596", to - 3 - Math.max(-shift, 0), y + 1, 3, 3);
      }
    }
  }
  for (let i = 0; i < posts; i++) {
    box(ctx, "#2f343b", postAt(i), deck - 38, 4, 38);
    box(ctx, "#5f6772", postAt(i), deck - 38, 1, 38);
  }
  box(ctx, "#7a2f27", 5, deck, w - 10, 5);
  box(ctx, "#a04a3f", 5, deck, w - 10, 1);
  shape(ctx, "#4f211b", [[72, deck + 5], [w - 72, deck + 5], [w - 94, deck + 10], [94, deck + 10]]);
  box(ctx, "#e6e1da", 34, deck + 2, 14, 1);
  bothEnds(ctx, w, () => {
    buffer(ctx, w, deck + 1);
    bogie(ctx, w - 42, h, 14, 7.5);
  });
}
