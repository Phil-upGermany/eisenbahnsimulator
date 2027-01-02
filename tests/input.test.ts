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

  it("belegt den Controller wie vom Nutzer gewünscht (angelehnt an TSW)", () => {
    const pressed = (...buttons: number[]) => [...padActions(pad(buttons)).values()];
    expect(pressed(7, 6, 5, 4)).toEqual(["brakeRelease", "brakeApply", "driveDown", "driveUp"]);
    expect(pressed(12, 13, 14, 15)).toEqual([
      "pantographUp",
      "pantographDown",
      "radioPrevious",
      "radioNext",
    ]);
    expect(pressed(10, 11)).toEqual(["zoomAutoToggle", "afbToggle"]);
    const sticks = (...axes: number[]) => [...padActions(pad([], axes)).values()];
    expect(sticks(0, -0.9, 0, -0.9)).toEqual(["zoomIn", "afbUp"]);
    expect(sticks(0.9, 0, 0, 0.9)).toEqual(["forward", "afbDown"]);
    expect(sticks(0.2, 0.2, 0, -0.2)).toEqual([]);
  });

  it("wertet einen schräg gehaltenen Stick nur in der stärkeren Richtung", () => {
    expect([...padActions(pad([], [-0.6, 0.8, 0, 0])).values()]).toEqual(["zoomOut"]);
  });

  it("bedient im Menü das Menü und nicht den Zug", () => {
    expect([...padActions(pad([7, 13, 0]), true).values()]).toEqual(["menuOk", "menuNext"]);
  });

  it("lässt das Horn beim Loslassen verstummen", () => {
    const sent: Command[] = [];
    const repeater = createRepeater((c) => sent.push(c));
    repeater.press("KeyH", "horn");
    repeater.update(3);
    repeater.releaseAll();
    expect(sent).toEqual([
      { type: "horn", on: true },
      { type: "horn", on: false },
    ]);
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
