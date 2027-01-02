/** Die einzelnen Einstellungen: was sie bedeuten und was sie sofort bewirken. */
import type { Radio } from "../audio/radio";
import type { Sound } from "../audio/sound";
import { readVolumes, VOLUME_NAMES, volumeParam, type VolumeName } from "../audio/volumes";
import type { Ask, Dialogs } from "../ui/dialogs";
import { createSettingsMenu, type Field } from "../ui/settingsMenu";
import { fillSelect } from "../ui/trainSelect";

/** Farben der Züge auf der Karte. */
const COLORS = {
  gelb: ["Gelb", "#ffd23f"],
  rot: ["Rot", "#ff6a55"],
  orange: ["Orange", "#ff9f43"],
  gruen: ["Grün", "#2ed573"],
  tuerkis: ["Türkis", "#2bd9d0"],
  violett: ["Violett", "#c08bff"],
  rosa: ["Rosa", "#ff8ad4"],
  weiss: ["Weiß", "#ffffff"],
} as const;
const DEFAULT_COLORS = { eigen: "gelb", fern: "rot", nah: "gruen", gueter: "violett" } as const;

/** Auto-Speichern: Standard ist alle 5 Minuten, 0 = aus. */
const autosaveMinutes = (value: string) => (value === "aus" ? 0 : Number(value || 5));

function part<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html`);
  return found as T;
}

interface Needs {
  dialogs: Dialogs;
  ask: Ask;
  params: URLSearchParams;
  wantedRenderer: string;
  sound: Sound;
  radio: Radio;
  onApply: (values: Record<string, string>, changed: string[]) => void;
}

export function createSettingsScreen({
  dialogs,
  ask,
  params,
  wantedRenderer,
  sound,
  radio,
  onApply,
}: Needs) {
  /** Auswahlfeld, dessen Wert sofort gilt; Unbekanntes wird zum ersten Eintrag mit Wert "". */
  const choiceField = (param: string, id: string, fallback: string, use: (value: string) => void) => {
    const control = part<HTMLSelectElement>(id);
    const wanted = params.get(param);
    const value = [...control.options].find((o) => o.value === wanted)?.value ?? fallback;
    use(value);
    return { param, control, value, onApply: use } satisfies Field;
  };

  let maxFps = 0;
  let autosaveMin = 0;

  const colorFields = Object.entries(DEFAULT_COLORS).map(([who, fallback]) => {
    const id = `farbe-${who}`;
    const label = part(id).dataset["name"]!;
    fillSelect(
      part<HTMLSelectElement>(id),
      Object.entries(COLORS).map(([value, [name]]) => ({ value, label: `${label}: ${name}` })),
    );
    return choiceField(id, id, fallback, (value) => {
      const [, color] = COLORS[value as keyof typeof COLORS];
      document.documentElement.style.setProperty(`--${id}`, color);
    });
  });

  const toggleField = (param: string, id: string, target: HTMLElement): Field => {
    const use = (value: string) => (target.hidden = value === "aus");
    const value = params.get(param) === "aus" ? "aus" : "";
    use(value);
    return { param, control: part<HTMLInputElement>(id), value, onApply: use };
  };

  const volumes = readVolumes((param) => params.get(param));
  const volumeFields = VOLUME_NAMES.map((name) => ({
    name,
    param: volumeParam(name),
    control: part<HTMLInputElement>(volumeParam(name)),
    value: String(volumes[name]),
  }));
  /** Gilt sofort zum Mithören; gespeichert wird erst bei „Übernehmen“. */
  const useVolumes = (valueOf: (field: (typeof volumeFields)[number]) => string) => {
    for (const field of volumeFields) volumes[field.name] = Number(valueOf(field));
    sound.setVolumes({ ...volumes });
    radio.setVolume((volumes.radio * volumes.gesamt) / 100);
  };
  const showVolumes = () => {
    for (const { control } of volumeFields) {
      control.nextElementSibling!.textContent = `${control.value} %`;
    }
  };
  const playSample = (name: VolumeName) => {
    if (name !== "radio") sound.preview(name === "gesamt" ? "horn" : name);
  };
  for (const { name, control } of volumeFields) {
    control.addEventListener("input", () => {
      useVolumes((field) => field.control.value);
      showVolumes();
      playSample(name);
    });
  }
  useVolumes((field) => field.value);

  const menu = createSettingsMenu(
    dialogs,
    {
      dialog: part("einstellungen"),
      apply: part("einstellungen-ok"),
      cancel: part("einstellungen-zurueck"),
    },
    [
      choiceField("autospeichern", "autospeichern", "", (v) => (autosaveMin = autosaveMinutes(v))),
      ...colorFields,
      choiceField("bildrate", "bildrate", "", (v) => (maxFps = Number(v))),
      // Gespeichert wird der Wunsch, nicht der Rückfall auf WebGL.
      { param: "renderer", control: part<HTMLSelectElement>("renderer"), value: wantedRenderer },
      toggleField("leiste", "zeige-leiste", part("leiste")),
      toggleField("wegweiser", "zeige-wegweiser", part("wegweiser")),
      toggleField("fps", "zeige-debug", part("debug")),
      ...volumeFields,
    ],
    {
      ask,
      onOpen: showVolumes,
      onClose: () => useVolumes((field) => field.value),
      onApply,
    },
  );

  return {
    open: menu.open,
    hasChanges: () => menu.hasChanges,
    /** Höchste Bildrate; 0 = offen. */
    get maxFps() {
      return maxFps;
    },
    /** Abstand zwischen zwei automatischen Speicherungen; 0 = aus. */
    get autosaveS() {
      return autosaveMin * 60;
    },
    get isMuted() {
      return volumes.gesamt === 0;
    },
  };
}
