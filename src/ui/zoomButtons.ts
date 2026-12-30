import type { Send } from "../input/commands";
import { bindButton } from "../input/pointer";

export function setupZoom(panel: HTMLElement, wheelTarget: HTMLElement, send: Send) {
  for (const button of panel.querySelectorAll("button")) {
    const type = button.dataset["zoom"] as "zoomIn" | "zoomOut" | "zoomAuto";
    bindButton(button, { type }, send);
  }
  wheelTarget.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      send({ type: event.deltaY > 0 ? "zoomOut" : "zoomIn" });
    },
    { passive: false },
  );
}
