/** Formular „Neues Spiel“: Modus, Strecke und Zug. */
import type { Values } from "../storage/settings";
import {
  factsOf,
  nameOf,
  partsCode,
  resolveParts,
  tooShortPlatforms,
  type Part,
} from "../data/formation";
import { mirrorNetwork } from "../data/mirror";
import { gradesBetween, networkStations, stationAfter } from "../data/route";
import type { OwnTrain } from "../storage/ownTrains";
import { freeSlot, MAX_NAME, nextName, type SaveMode, type Slots } from "../storage/saves";
import type { Dialogs } from "../ui/dialogs";
import { make } from "../ui/dom";
import { createTrainBuilder, describeFacts } from "../ui/trainBuilder";
import { showTrain } from "../ui/trainPicture";
import { fillSelect } from "../ui/trainSelect";
import { climbWarning } from "./climbWarning";
import type { RideBegin, World } from "./ride";

/** Werte der Richtungswahl: in Zählrichtung der Streckendateien oder entgegen. */
export const DIRECTIONS = { forward: "hin", back: "gegen" };
/** Führt über die Talbahn und zeigt gleich, wie die Weiche abzweigt. */
export const DEFAULT_TARGET = "Teststadt Nord";

export interface NewGame {
  name: string;
  mode: SaveMode;
  slot: number;
  parts: Part[];
  begin: RideBegin;
}

function part<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function createNewGame(
  dialogs: Dialogs,
  world: Pick<World, "units" | "wagons" | "consists" | "network">,
  /** Zuletzt gewählter Zug und Weg. */
  params: URLSearchParams,
  first: Part[],
  ownTrains: { get: () => OwnTrain[]; set: (trains: OwnTrain[]) => void },
  onStart: (game: NewGame) => void,
  /** Merkt sich die Auswahl für das nächste Mal. */
  remember: (values: Values) => void,
) {
  const { network } = world;
  const dialog = part<HTMLDialogElement>("neu");
  const nameInput = part<HTMLInputElement>("neu-name");
  const [startSelect, directionSelect, targetSelect] = ["start", "richtung", "ziel"].map((id) =>
    part<HTMLSelectElement>(id),
  ) as [HTMLSelectElement, HTMLSelectElement, HTMLSelectElement];
  const warnings = part("neu-hinweise");
  const full = part("neu-voll");
  const startButton = part<HTMLButtonElement>("losfahren");
  nameInput.maxLength = MAX_NAME;

  /** Dasselbe Netz in Gegenrichtung, für Auskünfte. */
  const backNetwork = mirrorNetwork(network);
  const inDirection = (value: string) => (value === DIRECTIONS.back ? backNetwork : network);
  const stations = networkStations(network).map((s) => s.station);
  const names = stations.map((s) => s.name);
  let parts = first;
  const known = (param: string, fallback: string) =>
    names.find((name) => name === params.get(param)) ?? fallback;

  fillSelect(startSelect, names.map((name) => ({ value: name, label: `Start: ${name}` })));
  fillSelect(targetSelect, names.map((name) => ({ value: name, label: `Ziel: ${name}` })));

  /** Die Richtung heißt nach dem nächsten Bahnhof; die Pfeile zeigen, wohin der Zug im Bild fährt. */
  const nameDirections = (value: string) => {
    const next = (direction: string) => stationAfter(inDirection(direction), startSelect.value);
    fillSelect(directionSelect, [
      { value: DIRECTIONS.forward, label: `→ Richtung ${next(DIRECTIONS.forward)}` },
      { value: DIRECTIONS.back, label: `← Richtung ${next(DIRECTIONS.back)}` },
    ]);
    directionSelect.value = value;
  };
  /** Steigungen auf dem gewählten Weg und Bahnhöfe, an die der Zug nicht ganz passt. */
  const warningsFor = (chosen: Part[]): string[] => {
    const resolved = resolveParts(chosen, world);
    const grades = gradesBetween(
      inDirection(directionSelect.value),
      startSelect.value,
      targetSelect.value,
    );
    const short = tooShortPlatforms(resolved, stations).map((s) => `${s.name} (${s.platformLengthM} m)`);
    const platforms =
      short.length === 0
        ? ""
        : short.length === stations.length
          ? "Der Zug ist länger als alle Bahnsteige auf dieser Karte."
          : `Der Zug ist länger als der Bahnsteig in ${short.join(", ")}.`;
    return [climbWarning(resolved, grades), platforms].filter(Boolean);
  };
  const refresh = () => {
    nameDirections(directionSelect.value);
    const resolved = resolveParts(parts, world);
    showTrain(part<HTMLCanvasElement>("neu-zug"), resolved);
    part("neu-zugname").textContent = nameOf(resolved);
    part("neu-zugdaten").textContent = describeFacts(factsOf(resolved));
    warnings.replaceChildren(...warningsFor(parts).map((text) => make("p", "hinweis-gelb", text)));
  };
  const builder = createTrainBuilder(
    dialogs, part<HTMLDialogElement>("zugwahl"), world, world.consists,
    { warningsFor, ownTrains: ownTrains.get, saveOwnTrains: ownTrains.set },
  );
  part("zug-aendern").addEventListener("click", () =>
    builder.open(parts, (chosen) => {
      parts = chosen;
      refresh();
    }),
  );

  startSelect.value = known("start", network.file.start);
  targetSelect.value = known("ziel", DEFAULT_TARGET);
  nameDirections(params.get("richtung") === DIRECTIONS.back ? DIRECTIONS.back : DIRECTIONS.forward);
  for (const select of [startSelect, directionSelect, targetSelect]) {
    select.addEventListener("change", refresh);
  }

  let slot: number | null = null;
  let suggested = "";
  const read = (): Omit<NewGame, "slot"> => {
    return {
      name: nameInput.value.trim() || suggested,
      // Die Karriere kommt erst in einer späteren Etappe und ist im Formular gesperrt.
      mode: "arcade",
      parts,
      begin: {
        station: startSelect.value,
        target: targetSelect.value,
        back: directionSelect.value === DIRECTIONS.back,
      },
    };
  };
  startButton.addEventListener("click", () => {
    if (slot === null) return;
    remember({
      start: startSelect.value,
      richtung: directionSelect.value,
      ziel: targetSelect.value,
      zug: partsCode(parts),
      // So hießen Wagenzahl und Ladung früher; jetzt steht beides im Zug.
      wagen: "",
      ladung: "",
    });
    onStart({ ...read(), slot });
  });
  part("neu-zurueck").addEventListener("click", dialogs.close);

  return {
    /** Die Auswahl, ohne zu starten: für den Hintergrund des Hauptmenüs. */
    read,
    open(slots: Slots) {
      slot = freeSlot(slots);
      suggested = nextName(slots, "Arcade");
      nameInput.value = "";
      nameInput.placeholder = suggested;
      full.hidden = slot !== null;
      startButton.disabled = slot === null;
      dialogs.open({ dialog, back: dialogs.close });
      // Erst danach, denn die Größe des Zugbilds hängt von der Breite des Fensters ab.
      refresh();
    },
  };
}
