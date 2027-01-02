/** Baut das Führerpult aus der Führerstanddatei zusammen. */
import type { CabFile } from "../data/schema";
import type { Send } from "../input/commands";
import { bindButton, bindHold, bindLever } from "../input/pointer";
import type { CabState, Lever } from "../sim/cab";
import type { Direction } from "../sim/types";
import { make, textWriter, writer } from "./dom";
import { createGauges, type GaugeScale, type GaugeValues } from "./gauges";

const percent = (v: number) => `${Math.round(Math.abs(v) * 100)} %`;

function createLever(lever: Lever, title: string, step: number, send: Send) {
  const view = make("div", `hebel ${lever}`);
  const slot = make("div", "schlitz");
  const knob = make("div", "griff");
  const value = make("strong");
  slot.appendChild(knob);
  view.append(make("span", "", title), slot, value);

  // Fahrschalter: oben Zugkraft, unten Bremse. Bremshebel: oben gelöst, unten angelegt.
  const range = lever === "drive" ? { top: 1, bottom: -1, step } : { top: 0, bottom: 1, step };
  bindLever(slot, range, (v) => send({ type: "set", lever, value: v }));

  const setKnob = writer((v) => (knob.style.top = v));
  const setValue = textWriter(value);
  return {
    view,
    update(v: number) {
      setKnob(`${(((v - range.top) / (range.bottom - range.top)) * 100).toFixed(1)}%`);
      const word = lever !== "drive" || v === 0 ? "" : v > 0 ? "Zug " : "Br. ";
      setValue(word + percent(v));
    },
  };
}

function button(text: string, send: Send, command: Parameters<Send>[0], className = "") {
  const node = make("button", className, text);
  node.type = "button";
  bindButton(node, command, send);
  return node;
}

function createReverser(style: "buttons" | "lever", send: Send) {
  const view = make("div", "richtung");
  const options: [string, Direction][] = [
    ["R", -1],
    ["0", 0],
    ["V", 1],
  ];
  if (style === "buttons") {
    const buttons = options.map(([label, value]) => {
      const node = button(label, send, { type: "direction", value });
      view.appendChild(node);
      return { node, value };
    });
    return {
      view,
      update(direction: Direction) {
        for (const { node, value } of buttons) {
          const pressed = String(value === direction);
          if (node.getAttribute("aria-pressed") !== pressed) {
            node.setAttribute("aria-pressed", pressed);
          }
        }
      },
    };
  }
  const slider = make("input");
  Object.assign(slider, { type: "range", min: "-1", max: "1", step: "1" });
  slider.setAttribute("aria-label", "Richtungshebel: rückwärts, null, vorwärts");
  view.append(make("span", "", "R"), slider, make("span", "", "V"));
  let direction: Direction = 1;
  slider.addEventListener("input", () => {
    send({ type: "direction", value: Number(slider.value) as Direction });
  });
  // Wurde das Umlegen abgelehnt (Zug fährt), springt der Hebel zurück.
  slider.addEventListener("change", () => {
    slider.value = String(direction);
    slider.blur();
  });
  return {
    view,
    update(next: Direction) {
      if (next !== direction || slider.value === "") slider.value = String(next);
      direction = next;
    },
  };
}

export function createCabView(
  root: HTMLElement,
  cab: CabFile,
  scale: GaugeScale,
  send: Send,
) {
  const left = make("div", "hebelgruppe");
  const right = make("div", "hebelgruppe");
  const middle = make("div", "mitte");
  const keys = make("div", "tasten");
  const gauges = createGauges(cab.displays, scale);
  middle.append(gauges.view, keys);
  root.replaceChildren(left, middle, right);

  const updates: ((state: CabState) => void)[] = [];
  for (const control of cab.controls) {
    switch (control.type) {
      case "driveLever": {
        const lever = createLever("drive", "Fahrschalter", control.step, send);
        right.appendChild(lever.view);
        updates.push((s) => lever.update(s.drive));
        break;
      }
      case "trainBrake": {
        const lever = createLever("trainBrake", "Zugbremse", control.step, send);
        left.appendChild(lever.view);
        updates.push((s) => lever.update(s.trainBrake));
        break;
      }
      case "directBrake": {
        const lever = createLever("directBrake", "Direkt", control.step, send);
        left.appendChild(lever.view);
        updates.push((s) => lever.update(s.directBrake));
        break;
      }
      case "reverser": {
        const reverser = createReverser(control.style, send);
        keys.appendChild(reverser.view);
        updates.push((s) => reverser.update(s.direction));
        break;
      }
      case "afb": {
        const group = make("div", "afb");
        const toggle = button("AFB", send, { type: "afbToggle" });
        const target = make("strong");
        group.append(
          toggle,
          button("−", send, { type: "afbStep", dir: -1 }),
          target,
          button("+", send, { type: "afbStep", dir: 1 }),
        );
        keys.appendChild(group);
        const setTarget = textWriter(target);
        const setOn = writer((v) => toggle.setAttribute("aria-pressed", v));
        updates.push((s) => {
          setTarget(String(s.afbTargetKmh));
          setOn(String(s.afbOn));
        });
        break;
      }
    }
  }

  const switches = make("div", "schalter");
  const emergency = button("Schnell­bremsung", send, { type: "emergency" }, "schnellbremse");
  const pantograph = button("Strom", send, { type: "pantograph" });
  pantograph.setAttribute("aria-label", "Stromabnehmer");
  const horn = make("button", "", "Horn");
  horn.type = "button";
  bindHold(horn, { type: "horn", on: true }, { type: "horn", on: false }, send);
  switches.append(pantograph, emergency, horn);
  keys.appendChild(switches);
  const setPantograph = writer((v) => pantograph.setAttribute("aria-pressed", v));
  updates.push((s) => setPantograph(String(s.pantographUp)));
  const setEmergency = writer((v) => emergency.setAttribute("aria-pressed", v));
  updates.push((s) => setEmergency(String(s.emergency)));

  return {
    update(state: CabState, values: GaugeValues) {
      for (const update of updates) update(state);
      gauges.update(values);
    },
  };
}
