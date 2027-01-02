import { Application } from "pixi.js";

export type RendererName = "webgpu" | "webgl";

/** Startet PixiJS. WebGPU wird bevorzugt, sonst greift automatisch WebGL. */
export async function createRenderer(preference: RendererName): Promise<Application> {
  const app = new Application();
  await app.init({
    preference,
    resizeTo: window,
    resolution: window.devicePixelRatio,
    autoDensity: true,
    antialias: false,
    background: 0x87b8e8,
    // Den Takt gibt die Bildschleife vor, damit sich die Bildrate begrenzen lässt.
    autoStart: false,
  });
  return app;
}

export function activeRenderer(app: Application): RendererName {
  return app.renderer.name === "webgpu" ? "webgpu" : "webgl";
}
