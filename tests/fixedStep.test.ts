import { describe, expect, it } from "vitest";
import { createFixedStepper, STEP_S } from "../src/sim/fixedStep";

function count(frames: number[]) {
  let steps = 0;
  const stepper = createFixedStepper(() => steps++);
  let alpha = 0;
  for (const frameS of frames) alpha = stepper.advance(frameS);
  return { steps, alpha };
}

describe("fester Zeitschritt", () => {
  it("rechnet unabhängig von der Bildrate gleich oft", () => {
    expect(count(Array(60).fill(1 / 60)).steps).toBe(50);
    expect(count(Array(144).fill(1 / 144)).steps).toBe(50);
  });

  it("liefert den angebrochenen Schritt für die Interpolation", () => {
    const { steps, alpha } = count([STEP_S * 1.5]);
    expect(steps).toBe(1);
    expect(alpha).toBeCloseTo(0.5);
  });

  it("holt nach langen Pausen nicht unbegrenzt auf", () => {
    expect(count([60]).steps).toBe(12);
  });
});
