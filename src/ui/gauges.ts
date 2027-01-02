/** Tacho und Balkenanzeigen. Bekommt fertige Werte und zeichnet sie. */
import type { CabFile } from "../data/schema";
import { make, textWriter, writer } from "./dom";

export interface GaugeValues {
  speedKmh: number;
  limitKmh: number | null;
  /** null = AFB aus. */
  afbTargetKmh: number | null;
  tractiveForceN: number;
  brakeForceN: number;
  electricPowerW: number;
  currentA: number;
}

export interface GaugeScale {
  maxSpeedKmh: number;
  /** Höchstgeschwindigkeit des ganzen Zuges (Wagen können sie senken). */
  trainMaxKmh: number;
  maxBrakeForceN: number;
  maxForceN: number;
  maxPowerW: number;
  maxCurrentA: number;
}

const SVG = "http://www.w3.org/2000/svg";
/** Der Zeiger dreht sich über 270 Grad. */
const SWEEP_DEG = 270;

function shape(parent: Element, tag: string, attributes: Record<string, string | number>) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  parent.appendChild(node);
  return node;
}

function createSpeedometer(maxKmh: number, trainMaxKmh: number) {
  const top = Math.ceil(maxKmh / 20) * 20;
  const angle = (kmh: number) =>
    -SWEEP_DEG / 2 + (Math.min(Math.max(kmh, 0), top) / top) * SWEEP_DEG;
  const view = document.createElementNS(SVG, "svg");
  view.setAttribute("viewBox", "-60 -60 120 120");
  view.setAttribute("class", "tacho");
  shape(view, "circle", { r: 58, class: "blatt" });
  // Bei sehr schnellen Zügen nur halb so viele Striche, sonst wird es zu eng.
  const tickKmh = top > 200 ? 20 : 10;
  for (let kmh = 0; kmh <= top; kmh += tickKmh) {
    const major = kmh % (4 * tickKmh) === 0;
    shape(view, "line", {
      y1: -55,
      y2: major ? -46 : -50,
      class: "strich",
      transform: `rotate(${angle(kmh)})`,
    });
    if (!major) continue;
    const rad = (angle(kmh) * Math.PI) / 180;
    shape(view, "text", { x: Math.sin(rad) * 36, y: -Math.cos(rad) * 36 + 3 }).textContent =
      String(kmh);
  }
  const target = shape(view, "path", { d: "M0,-47 L5,-57 L-5,-57 Z", class: "soll" });
  const limit = shape(view, "path", { d: "M0,-48 L6,-59 L-6,-59 Z", class: "erlaubt" });
  const needle = shape(view, "line", { y1: 8, y2: -48, class: "zeiger" });
  const digits = shape(view, "text", { x: 0, y: 34, class: "ziffern" });
  shape(view, "text", { x: 0, y: 45 }).textContent = "km/h";

  const setNeedle = writer((v) => needle.setAttribute("transform", `rotate(${v})`));
  const setTarget = writer((v) => {
    target.setAttribute("visibility", v ? "visible" : "hidden");
    if (v) target.setAttribute("transform", `rotate(${v})`);
  });
  const setDigits = textWriter(digits);
  const setLimit = writer((v) => limit.setAttribute("transform", `rotate(${v})`));
  const setOver = writer((v) => view.classList.toggle("zu-schnell", v === "ja"));

  return {
    view,
    update({ speedKmh, limitKmh, afbTargetKmh }: GaugeValues) {
      setNeedle(angle(speedKmh).toFixed(1));
      setDigits(speedKmh.toFixed(1).replace(".", ","));
      // Roter Zeiger: erlaubt ist das Kleinere aus Strecke und Zug.
      setLimit(angle(Math.min(limitKmh ?? trainMaxKmh, trainMaxKmh)).toFixed(1));
      setTarget(afbTargetKmh === null ? "" : String(angle(afbTargetKmh)));
      setOver(limitKmh !== null && Math.round(speedKmh) > limitKmh + 2 ? "ja" : "nein");
    },
  };
}

function createBar(max: number) {
  const view = make("div", "balken");
  const label = make("span");
  const value = make("strong");
  const track = make("div", "bahn");
  const fill = make("div", "fuellung");
  track.appendChild(fill);
  view.append(label, track, value);
  const setLabel = textWriter(label);
  const setValue = textWriter(value);
  const setWidth = writer((v) => (fill.style.transform = `scaleX(${v})`));
  const setBraking = writer((v) => view.classList.toggle("bremst", v === "ja"));

  return {
    view,
    update(name: string, amount: number, text: string, braking: boolean) {
      setLabel(name);
      setValue(text);
      setWidth(Math.min(Math.abs(amount) / max, 1).toFixed(3));
      setBraking(braking ? "ja" : "nein");
    },
  };
}

/** Runde Anzeige für die Bremskraft: Bogen und Zahl in kN. */
function createBrakeDial(maxForceN: number) {
  const view = document.createElementNS(SVG, "svg");
  view.setAttribute("viewBox", "-50 -50 100 100");
  view.setAttribute("class", "bremsuhr");
  const arc = { r: 40, pathLength: 360, transform: "rotate(135)" };
  shape(view, "circle", { ...arc, class: "bogen", "stroke-dasharray": "270 360" });
  const fill = shape(view, "circle", { ...arc, class: "wert", "stroke-dasharray": "0 360" });
  const digits = shape(view, "text", { x: 0, y: 4, class: "ziffern" });
  shape(view, "text", { x: 0, y: 17 }).textContent = "kN";
  shape(view, "text", { x: 0, y: 44 }).textContent = "Bremse";
  const setDigits = textWriter(digits);
  const setArc = writer((v) => {
    fill.setAttribute("stroke-dasharray", `${v} 360`);
    fill.setAttribute("visibility", v === "0" ? "hidden" : "visible");
  });

  return {
    view,
    update(forceN: number) {
      setDigits(String(Math.round(forceN / 1000)));
      setArc((Math.min(forceN / maxForceN, 1) * 270).toFixed(0));
    },
  };
}

export function createGauges(displays: CabFile["displays"], scale: GaugeScale) {
  const view = make("div", "anzeigen");
  const bars = make("div", "balkenfeld");
  const updates: ((values: GaugeValues) => void)[] = [];

  for (const display of displays) {
    if (display === "speed") {
      const speedometer = createSpeedometer(scale.maxSpeedKmh, scale.trainMaxKmh);
      view.appendChild(speedometer.view);
      updates.push(speedometer.update);
      continue;
    }
    if (display === "tractiveForce") {
      const dial = createBrakeDial(scale.maxBrakeForceN);
      view.appendChild(dial.view);
      updates.push((v) => dial.update(v.brakeForceN));
    }
    const max =
      display === "tractiveForce"
        ? scale.maxForceN
        : display === "power"
          ? scale.maxPowerW
          : scale.maxCurrentA;
    const bar = createBar(max);
    bars.appendChild(bar.view);
    updates.push((v) => {
      if (display === "tractiveForce") {
        const kn = Math.round(v.tractiveForceN / 1000);
        bar.update("Zugkraft", v.tractiveForceN, `${kn} kN`, false);
      } else if (display === "power") {
        const feeding = v.electricPowerW < 0;
        const kw = Math.round(Math.abs(v.electricPowerW) / 1000);
        bar.update(feeding ? "Rückspeisung" : "Leistung", v.electricPowerW, `${kw} kW`, feeding);
      } else {
        const a = Math.round(Math.abs(v.currentA));
        bar.update("Strom", v.currentA, `${a} A`, v.currentA < 0);
      }
    });
  }
  view.appendChild(bars);

  return {
    view,
    update(values: GaugeValues) {
      for (const update of updates) update(values);
    },
  };
}
