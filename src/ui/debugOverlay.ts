import type { RendererName } from "../render/createRenderer";

export interface DebugInfo {
  renderer: RendererName;
  fps: number;
  widthPx: number;
  heightPx: number;
}

const LABELS: Record<RendererName, string> = { webgpu: "WebGPU", webgl: "WebGL" };

export function createDebugOverlay(element: HTMLElement) {
  return {
    show({ renderer, fps, widthPx, heightPx }: DebugInfo) {
      element.textContent =
        `Renderer: ${LABELS[renderer]}\n` +
        `FPS: ${Math.round(fps)}\n` +
        `Fenster: ${widthPx} × ${heightPx}`;
    },
  };
}
