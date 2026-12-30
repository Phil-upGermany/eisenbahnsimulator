/**
 * Hintergrund in mehreren Ebenen: Je weiter weg, desto langsamer zieht eine
 * Ebene vorbei und desto weniger ändert sich ihre Größe beim Zoomen. Jede Ebene
 * wiederholt sich nahtlos und wird nur einmal je Bildschirmgröße gezeichnet.
 */
import { Container, Graphics } from "pixi.js";
import { backdropScale, backdropX, MAX_VIEW_M } from "./camera";

const TILE = 1600;
/** Kantenlänge der groben Pixel; teilt die Kachel ohne Rest, damit nichts springt. */
const STEP = 8;
/** Bis hier unter das Gleis reichen die Flächen, auch verkleinert. */
const DEEP = 200;
/** Lage des Sees innerhalb einer Kachel; dort haben die vorderen Hügel ein Tal. */
const LAKE_FROM = 560;
const LAKE_TO = 1040;

type Height = (x: number) => number;

/** Summe von Wellen, die genau in die Kachel passen; Ergebnis 0 bis 1. */
function waves(parts: [count: number, size: number, shift: number][]): Height {
  const total = parts.reduce((sum, [, size]) => sum + size, 0);
  return (x) =>
    parts.reduce(
      (sum, [count, size, shift]) =>
        sum + (size * (1 + Math.sin((x / TILE) * Math.PI * 2 * count + shift))) / 2,
      0,
    ) / total;
}

/** Breite des Ufers: so weit reicht das Wasser seitlich unter die Hügel. */
const SHORE = 180;

/** Abstand zum Tal, in dem der See liegt. */
function lakeDistance(x: number): number {
  const local = x % TILE;
  return Math.max(LAKE_FROM - local, local - LAKE_TO, 0);
}

/**
 * Höhe der vorderen Hügel: im Tal 0, am Rand des Wassers mindestens so hoch wie der
 * Wasserspiegel, damit der See nie mit einer senkrechten Kante endet.
 */
function lakeHill(x: number, natural: number, waterDepth: number): number {
  const distance = lakeDistance(x);
  const bank = (waterDepth + 6) * Math.min(Math.max(1 - (distance - SHORE) / 150, 0), 1);
  return Math.max(natural, bank) * Math.min(distance / SHORE, 1) - 2;
}

const snap = (v: number) => Math.round(v / 4) * 4;

function ridge(g: Graphics, width: number, base: number, top: Height, color: number) {
  const points: number[] = [0, base + DEEP];
  for (let x = 0; x <= width; x += STEP) {
    const y = snap(base - top(x));
    points.push(x, y, x + STEP, y);
  }
  points.push(width + STEP, base + DEEP);
  g.poly(points).fill(color);
}

/** Wiederholt ein Motiv an festen Stellen jeder Kachel. */
function eachTile(width: number, draw: (offset: number) => void) {
  for (let offset = 0; offset < width; offset += TILE) draw(offset);
}

interface Layer {
  /** Anteil der Geschwindigkeit des Vordergrunds. */
  factor: number;
  /** Wie stark die Ebene beim Zoomen mitgeht (0 = gar nicht, 1 = wie das Gleis). */
  nearness: number;
  draw(g: Graphics, width: number, base: number): void;
}

const LAYERS: Layer[] = [
  {
    factor: 0.02,
    nearness: 0.04,
    draw(g, width, base) {
      eachTile(width, (offset) => {
        for (const [x, y, size] of [[120, 0.12, 1], [520, 0.3, 0.7], [880, 0.08, 0.8], [1310, 0.22, 1.2]] as const) {
          const left = offset + x;
          const top = snap(base * y);
          g.rect(left, top + 8, 96 * size, 16 * size).fill(0xffffff);
          g.rect(left + 16 * size, top, 40 * size, 12 * size).fill(0xffffff);
          g.rect(left + 44 * size, top + 4, 36 * size, 12 * size).fill(0xf1f6fc);
        }
      });
    },
  },
  {
    // Gebirge mit Schneegipfeln
    factor: 0.04,
    nearness: 0.1,
    draw(g, width, base) {
      const shape = waves([[3, 1, 0.4], [7, 0.45, 2.1], [17, 0.12, 1]]);
      const top: Height = (x) => base * (0.22 + 0.45 * shape(x));
      ridge(g, width, base, top, 0x6d86ad);
      const snowLine = base * 0.55;
      for (let x = 0; x <= width; x += STEP) {
        const height = top(x);
        if (height <= snowLine) continue;
        const y = snap(base - height);
        g.rect(x, y, STEP, snap((height - snowLine) * 0.8) + 4).fill(0xeef3f8);
      }
    },
  },
  {
    // Mittelgebirge
    factor: 0.1,
    nearness: 0.2,
    draw(g, width, base) {
      const shape = waves([[4, 1, 2.6], [9, 0.4, 0.3]]);
      ridge(g, width, base, (x) => base * (0.14 + 0.24 * shape(x)), 0x5b8a7a);
    },
  },
  {
    // See im Tal, davor Hügel mit Wald und Dörfern
    factor: 0.22,
    nearness: 0.35,
    draw(g, width, base) {
      const depth = Math.max(base * 0.13, 22);
      eachTile(width, (offset) => {
        const left = offset + LAKE_FROM - SHORE;
        const size = LAKE_TO - LAKE_FROM + 2 * SHORE;
        g.rect(left, base - depth, size, depth + DEEP).fill(0x4f93c9);
        g.rect(left, base - depth, size, 3).fill(0xa9d4ee);
        for (let i = 0; i < 26; i++) {
          const x = left + 20 + ((i * 149) % (size - 60));
          g.rect(x, base - depth + 6 + ((i * 7) % Math.max(depth - 8, 1)), 18, 2).fill(0x8cc3e6);
        }
        // Segelboot
        const boat = offset + 790;
        g.rect(boat, base - depth * 0.5, 22, 4).fill(0x5a3b22);
        g.poly([boat + 10, base - depth * 0.5 - 18, boat + 10, base - depth * 0.5, boat + 22, base - depth * 0.5]).fill(0xffffff);
      });

      const shape = waves([[5, 1, 1.2], [13, 0.35, 0]]);
      const top: Height = (x) => lakeHill(x, base * (0.05 + 0.17 * shape(x)) + 6, depth);
      ridge(g, width, base, top, 0x3f7350);
      // Tannen auf den Hügeln
      eachTile(width, (offset) => {
        for (let local = 10; local < TILE; local += 17) {
          const x = offset + local;
          const height = top(x);
          if (height < 14 || Math.sin(local * 0.71) < -0.2) continue;
          const y = base - height + 8;
          g.poly([x - 7, y, x, y - 18, x + 7, y]).fill(0x2c5a3d);
        }
      });
      // Dorf mit Kirche
      eachTile(width, (offset) => {
        for (const x of [180, 214, 262, 296, 1330, 1368]) {
          const left = offset + x;
          const y = snap(base - top(x) * 0.45);
          g.rect(left, y - 12, 22, 14).fill(0xe8dcc0);
          g.poly([left - 3, y - 12, left + 11, y - 23, left + 25, y - 12]).fill(0xa34a36);
        }
        const church = offset + 236;
        const y = snap(base - top(236) * 0.45);
        g.rect(church, y - 34, 14, 36).fill(0xf0e8d6);
        g.poly([church - 2, y - 34, church + 7, y - 56, church + 16, y - 34]).fill(0x4c5563);
      });
    },
  },
];

export function createBackground() {
  const view = new Container();
  const layers = LAYERS.map((layer) => {
    const graphics = new Graphics();
    view.addChild(graphics);
    return { ...layer, graphics };
  });
  let drawnFor = "";

  return {
    view,
    /** `base`: Bildschirmhöhe des Gleises in Bildmitte; `scrollPx`: Kameraweg in Bildpunkten. */
    update(screenW: number, base: number, scrollPx: number, viewWidthM: number) {
      const size = `${screenW}x${Math.round(base)}`;
      if (size !== drawnFor) {
        drawnFor = size;
        for (const layer of layers) {
          // So breit, dass auch ganz herausgezoomt nichts fehlt.
          const widest = screenW / backdropScale(MAX_VIEW_M, layer.nearness);
          const width = (Math.ceil(widest / TILE) + 1) * TILE;
          layer.draw(layer.graphics.clear(), width, Math.round(base));
        }
      }
      for (const layer of layers) {
        const scale = backdropScale(viewWidthM, layer.nearness);
        const x = backdropX(screenW, scrollPx * layer.factor, scale, TILE);
        layer.graphics.scale.set(scale);
        // Verkleinert wird zur Gleislinie hin.
        layer.graphics.position.set(Math.round(x), Math.round(base * (1 - scale)));
      }
    },
  };
}
