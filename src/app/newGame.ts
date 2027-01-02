/** Formular „Neues Spiel“: Modus, Strecke und Zug. */
import type { Values } from "../storage/settings";
import { mirrorNetwork } from "../data/mirror";
import { gradesBetween, networkStations, stationAfter } from "../data/route";
import { freeSlot, MAX_NAME, nextName, type SaveMode, type Slots } from "../storage/saves";
import type { Dialogs } from "../ui/dialogs";
import { fillSelect } from "../ui/trainSelect";
import { trainOptions, trainValue, wagonCount, type Choice } from "./choice";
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
  choice: Choice;
  begin: RideBegin;
}

function part<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function createNewGame(
  dialogs: Dialogs,
  { units, wagons, network }: Pick<World, "units" | "wagons" | "network">,
  /** Zuletzt gewählter Zug und Weg. */
  params: URLSearchParams,
  first: Choice,
  onStart: (game: NewGame) => void,
  /** Merkt sich die Auswahl für das nächste Mal. */
  remember: (values: Values) => void,
) {
  const dialog = part<HTMLDialogElement>("neu");
  const nameInput = part<HTMLInputElement>("neu-name");
  const [startSelect, directionSelect, targetSelect, trainSelect, wagonSelect, loadSelect] = [
    "start", "richtung", "ziel", "zug", "wagen", "ladung",
  ].map((id) => part<HTMLSelectElement>(id)) as [
    HTMLSelectElement, HTMLSelectElement, HTMLSelectElement,
    HTMLSelectElement, HTMLSelectElement, HTMLSelectElement,
  ];
  const warning = part("steigungswarnung");
  const full = part("neu-voll");
  const startButton = part<HTMLButtonElement>("losfahren");
  nameInput.maxLength = MAX_NAME;

  /** Dasselbe Netz in Gegenrichtung, für Auskünfte. */
  const backNetwork = mirrorNetwork(network);
  const inDirection = (value: string) => (value === DIRECTIONS.back ? backNetwork : network);
  const names = networkStations(network).map((s) => s.station.name);
  const trains = trainOptions(units, wagons);
  const chosenTrain = () => trains.find((t) => t.value === trainSelect.value)!;
  const known = (param: string, fallback: string) =>
    names.find((name) => name === params.get(param)) ?? fallback;

  fillSelect(startSelect, names.map((name) => ({ value: name, label: `Start: ${name}` })));
  fillSelect(targetSelect, names.map((name) => ({ value: name, label: `Ziel: ${name}` })));
  fillSelect(trainSelect, trains);

  /** Die Richtung heißt nach dem nächsten Bahnhof; die Pfeile zeigen, wohin der Zug im Bild fährt. */
  const nameDirections = (value: string) => {
    const next = (direction: string) => stationAfter(inDirection(direction), startSelect.value);
    fillSelect(directionSelect, [
      { value: DIRECTIONS.forward, label: `→ Richtung ${next(DIRECTIONS.forward)}` },
      { value: DIRECTIONS.back, label: `← Richtung ${next(DIRECTIONS.back)}` },
    ]);
    directionSelect.value = value;
  };
  /** Wagenzahl und Ladung passend zur Wagenart; an einen Triebzug kommen keine Wagen. */
  const offerWagons = (count: number, load: string) => {
    const { wagon } = chosenTrain();
    wagonSelect.disabled = loadSelect.disabled = !wagon;
    fillSelect(
      wagonSelect,
      (wagon?.counts ?? [0]).map((n) => ({ value: String(n), label: `${n} Wagen` })),
    );
    fillSelect(loadSelect, [
      { value: "leer", label: wagon?.emptyName ?? "leer" },
      { value: "beladen", label: wagon?.loadedName ?? "beladen" },
    ]);
    wagonSelect.value = String(wagon ? wagonCount(wagon, count) : 0);
    loadSelect.value = load;
  };
  const warn = () => {
    const { unit, wagon } = chosenTrain();
    const grades = gradesBetween(
      inDirection(directionSelect.value),
      startSelect.value,
      targetSelect.value,
    );
    const loaded = loadSelect.value === "beladen";
    warning.textContent = climbWarning(unit, wagon, Number(wagonSelect.value), loaded, grades);
    warning.hidden = !warning.textContent;
  };
  const refresh = () => {
    nameDirections(directionSelect.value);
    offerWagons(Number(wagonSelect.value), loadSelect.value);
    warn();
  };

  startSelect.value = known("start", network.file.start);
  targetSelect.value = known("ziel", DEFAULT_TARGET);
  trainSelect.value = trainValue(first, trains);
  nameDirections(params.get("richtung") === DIRECTIONS.back ? DIRECTIONS.back : DIRECTIONS.forward);
  offerWagons(first.count, first.loaded ? "beladen" : "leer");
  for (const select of [startSelect, directionSelect, targetSelect, trainSelect, wagonSelect, loadSelect]) {
    select.addEventListener("change", refresh);
  }

  let slot: number | null = null;
  let suggested = "";
  const read = (): Omit<NewGame, "slot"> => {
    const { unit, wagon } = chosenTrain();
    return {
      name: nameInput.value.trim() || suggested,
      // Die Karriere kommt erst in einer späteren Etappe und ist im Formular gesperrt.
      mode: "arcade",
      choice: {
        unit,
        wagon: wagon ?? wagons[0]!,
        count: Number(wagonSelect.value),
        loaded: loadSelect.value === "beladen",
      },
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
      zug: trainSelect.value,
      wagen: wagonSelect.value,
      ladung: loadSelect.value,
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
      refresh();
      dialogs.open({ dialog, back: dialogs.close });
    },
  };
}
