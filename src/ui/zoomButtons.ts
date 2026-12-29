interface Zoomable {
  zoomBy(factor: number): void;
  useAuto(): void;
}

const STEP = 1.3;

export function setupZoom(panel: HTMLElement, wheelTarget: HTMLElement, camera: Zoomable) {
  const actions: Record<string, () => void> = {
    in: () => camera.zoomBy(1 / STEP),
    out: () => camera.zoomBy(STEP),
    auto: () => camera.useAuto(),
  };
  for (const button of panel.querySelectorAll("button")) {
    button.addEventListener("click", actions[button.dataset["zoom"]!]!);
  }
  wheelTarget.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      camera.zoomBy(event.deltaY > 0 ? 1.12 : 1 / 1.12);
    },
    { passive: false },
  );
}
