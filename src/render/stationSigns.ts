import { Container, Text } from "pixi.js";
import type { TrackFile } from "../data/schema";
import type { Span } from "../data/sideTracks";

/** Bahnhofsnamen in Bildschirmgröße, damit sie bei jedem Zoom lesbar bleiben. */
export function createStationSigns(track: TrackFile) {
  const view = new Container();
  const signs = track.stations.map((station) => {
    const text = new Text({
      text: station.name,
      style: {
        fontFamily: "system-ui, sans-serif",
        fontSize: 18,
        fill: 0xffffff,
        stroke: { color: 0x1c3f6e, width: 6 },
      },
    });
    text.anchor.set(0.5, 1);
    view.addChild(text);
    return { station, text };
  });

  return {
    view,
    update(toScreen: (xM: number, heightM: number) => { x: number; y: number }, visible: Span) {
      for (const { station, text } of signs) {
        const xM = station.positionM - station.platformLengthM / 2;
        text.visible = xM > visible.fromM && xM < visible.toM;
        if (!text.visible) continue;
        const point = toScreen(xM, 8);
        text.position.set(Math.round(point.x), Math.round(point.y));
      }
    },
  };
}
