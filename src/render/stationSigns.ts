import { Container, Text } from "pixi.js";
import type { TrackFile } from "../data/schema";
import { elevationAtM } from "../sim/track";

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
    update(toScreen: (xM: number, yM: number) => { x: number; y: number }) {
      for (const { station, text } of signs) {
        const xM = station.positionM - station.platformLengthM / 2;
        const point = toScreen(xM, -elevationAtM(track.grades, xM) - 8);
        text.position.set(Math.round(point.x), Math.round(point.y));
      }
    },
  };
}
