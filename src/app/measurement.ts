/** 60-FPS-Messung im laufenden Betrieb; das Ergebnis steht danach in den Einstellungen. */
import type { Dialogs } from "../ui/dialogs";
import type { Say } from "../ui/messages";
import { createFpsTest, describeResult } from "./fpsTest";

interface Parts {
  button: HTMLButtonElement;
  result: HTMLElement;
}

export function createMeasurement(
  dialogs: Dialogs,
  { button, result }: Parts,
  say: Say,
  hasChanges: () => boolean,
  /** Was gemessen wurde, z. B. „WebGPU, 40 Wagen“. */
  describe: () => string,
) {
  let test: ReturnType<typeof createFpsTest> | null = null;
  let shownS = 0;

  const show = (text: string) => {
    result.textContent = text;
    result.hidden = false;
    result.scrollIntoView({ block: "nearest" });
  };
  const finish = (text: string) => {
    test = null;
    dialogs.restore();
    show(text);
  };

  button.addEventListener("click", () => {
    if (hasChanges()) {
      show("Erst die Änderungen übernehmen oder verwerfen.");
      return;
    }
    result.hidden = true;
    dialogs.hide();
    test = createFpsTest();
    shownS = 0;
  });

  return {
    get isRunning() {
      return test !== null;
    },
    cancel() {
      if (test) finish("Messung abgebrochen.");
    },
    update(frameS: number) {
      if (!test) return;
      if (document.hidden) {
        finish("Messung abgebrochen.");
        return;
      }
      const measured = test.add(frameS);
      if (measured) {
        finish(`${describeResult(measured)} (${describe()})`);
        return;
      }
      const remainingS = Math.ceil(test.remainingS);
      if (remainingS === shownS) return;
      shownS = remainingS;
      say(`60-FPS-Messung: noch ${remainingS} s`, false, 2);
    },
  };
}
