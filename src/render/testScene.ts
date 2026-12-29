import { Container, Graphics } from "pixi.js";

/** Vorläufige Szene: Boden, Gleis und eine Marke, an der man Ruckeln erkennt. */
export function createTestScene() {
  const view = new Container();
  const ground = new Graphics();
  const marker = new Graphics().rect(0, -24, 48, 24).fill(0xc0392b);
  view.addChild(ground, marker);

  return {
    view,
    /** position: 0 (linker Rand) bis 1 (rechter Rand). */
    update(widthPx: number, heightPx: number, position: number) {
      const railY = Math.round(heightPx * 0.7);
      ground
        .clear()
        .rect(0, railY, widthPx, heightPx - railY)
        .fill(0x4f8a3c)
        .rect(0, railY, widthPx, 6)
        .fill(0x55504a);
      marker.position.set(position * (widthPx - marker.width), railY);
    },
  };
}
