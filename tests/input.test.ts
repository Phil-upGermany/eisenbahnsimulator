import { describe, expect, it } from "vitest";
import type { Command } from "../src/input/commands";
import { padActions } from "../src/input/gamepad";
import { actionForKey } from "../src/input/keyboard";
import { createRepeater } from "../src/input/repeater";

const pad = (pressed: number[], axes = [0, 0, 0, 0]) => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
  axes,
});

describe("Eingabe", () => {
  it("belegt WASD und Pfeiltasten gleich", () => {
    expect(actionForKey("KeyW", "w")).toBe(actionForKey("ArrowUp", "ArrowUp"));
    expect(actionForKey("KeyD", "d")).toBe("brakeApply");
    expect(actionForKey("Escape", "Escape")).toBe("menu");
    expect(actionForKey("BracketRight", "+")).toBe("zoomIn");
  });

  it("übersetzt Gamepad-Knöpfe und Sticks in dieselben Aktionen", () => {
    expect([...padActions(pad([1], [0, 0.9, 0, -0.9])).values()]).toEqual([
      "emergency",
      "brakeApply",
      "driveUp",
    ]);
    expect(padActions(pad([], [0, 0.2, 0, -0.2])).size).toBe(0);
  });

  it("wiederholt gehaltene Tasten und meldet nur den ersten Druck als neu", () => {
    const sent: Command[] = [];
    const repeater = createRepeater((c) => sent.push(c));
    repeater.press("KeyW", "driveUp");
    repeater.update(0.4);
    repeater.release("KeyW");
    repeater.update(1);
    expect(sent.map((c) => c.type === "step" && c.fresh)).toEqual([true, false]);
  });

  it("wiederholt Umschalter nicht", () => {
    const sent: Command[] = [];
    const repeater = createRepeater((c) => sent.push(c));
    repeater.press("KeyT", "afbToggle");
    repeater.update(5);
    expect(sent).toHaveLength(1);
  });
});
