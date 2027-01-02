/** Zugauswahl: fertige und eigene Züge mit Bild, und der Baukasten zum Zusammenstellen. */
import {
  categoryOf,
  factsOf,
  MAX_FREIGHT_M,
  MAX_LOCOS,
  MAX_PASSENGER_M,
  nameOf,
  problemsOf,
  resolveParts,
  samePartsAs,
  tidyParts,
  type Catalog,
  type Category,
  type Facts,
  type Part,
} from "../data/formation";
import type { ConsistFile } from "../data/schema";
import {
  draftOf,
  isAllowed,
  moveGroup,
  partsOf,
  withGroup,
  withUnit,
  withWagons,
  type Draft,
} from "../data/trainDraft";
import { MAX_OWN_TRAINS, MAX_TRAIN_NAME, type OwnTrain } from "../storage/ownTrains";
import type { Dialogs } from "./dialogs";
import { make } from "./dom";
import { showTrain, trainPicture } from "./trainPicture";

type Tab = Category | "own";

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
/** Bildpunkte je Meter auf den Karten. */
const CARD_SCALE = 5;
/** So viele Wagen kommen beim ersten Antippen dazu. */
const FIRST_COUNT = { passenger: 1, freight: 5 };

/** Die wichtigsten Zahlen eines Zuges in einer Zeile. */
export function describeFacts(facts: Facts): string {
  const { lengthM, massT, maxSpeedKmh, powerKw, seats, cargoT, cargoCapacityT } = facts;
  return [
    `${number.format(lengthM)} m`,
    `${number.format(massT)} t`,
    `bis ${maxSpeedKmh} km/h`,
    `${number.format(powerKw)} kW`,
    ...(seats > 0 ? [`${number.format(seats)} Sitzplätze`] : []),
    ...(cargoCapacityT > 0
      ? [`Ladung ${number.format(cargoT)} von ${number.format(cargoCapacityT)} t (${Math.round((cargoT / cargoCapacityT) * 100)} %)`]
      : []),
  ].join(" · ");
}

interface Hooks {
  /** Hinweise zur gewählten Strecke, z. B. Steigung und Bahnsteige. */
  warningsFor: (parts: Part[]) => string[];
  ownTrains: () => OwnTrain[];
  saveOwnTrains: (trains: OwnTrain[]) => void;
}

const find = <T extends HTMLElement>(root: HTMLElement, name: string) =>
  root.querySelector<T>(`[data-teil="${name}"]`)!;

export function createTrainBuilder(
  dialogs: Dialogs,
  dialog: HTMLDialogElement,
  catalog: Catalog,
  consists: ConsistFile[],
  { warningsFor, ownTrains, saveOwnTrains }: Hooks,
) {
  const { units, wagons } = catalog;
  const strip = find<HTMLCanvasElement>(dialog, "zug");
  const title = find(dialog, "name");
  const factsLine = find(dialog, "daten");
  const gauge = find(dialog, "laenge");
  const notes = find(dialog, "hinweise");
  const content = find(dialog, "inhalt");
  const done = find<HTMLButtonElement>(dialog, "fertig");
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>("[data-zugart]")];

  let draft: Draft = { unitId: units[0]!.id, front: 1, rear: 0, groups: [] };
  let tab: Tab = "passenger";
  let onDone: (parts: Part[]) => void = () => {};

  /** `key` bleibt nach dem Neuzeichnen gleich, damit die Auswahl mit dem Gamepad nicht springt. */
  function button(key: string, text: string, onClick: () => void, options: { label?: string; className?: string; off?: boolean; pressed?: boolean } = {}) {
    const node = make("button", options.className ?? "", text);
    node.type = "button";
    node.dataset["key"] = key;
    node.disabled = options.off ?? false;
    if (options.label) node.setAttribute("aria-label", options.label);
    if (options.pressed !== undefined) node.setAttribute("aria-pressed", String(options.pressed));
    node.addEventListener("click", onClick);
    return node;
  }

  function card(key: string, parts: Part[], name: string, text: string, onClick: () => void, options: { off?: boolean; pressed?: boolean } = {}) {
    const node = button(key, "", onClick, { ...options, className: "karte-zug" });
    node.append(
      trainPicture(resolveParts(parts, catalog), CARD_SCALE),
      make("span", "", name),
      make("small", "", text),
    );
    return node;
  }

  const change = (next: Draft) => {
    draft = next;
    render();
  };
  /** Knopf zum Verändern; gesperrt, wenn der Zug dadurch nicht mehr erlaubt wäre. */
  const stepButton = (key: string, text: string, label: string, next: Draft, possible = true) =>
    button(key, text, () => change(next), { label, off: !possible || !isAllowed(next, catalog) });

  const section = (heading: string, className: string, nodes: Node[]) => {
    const box = make("div", className);
    box.append(...nodes);
    return [make("h3", "", heading), box];
  };

  const presetsOf = (category: Category) =>
    consists.filter((c) => categoryOf(resolveParts(c.vehicles, catalog)) === category);

  function presets(category: Category) {
    const parts = partsOf(draft);
    return section(
      "Fertige Züge",
      "karten",
      presetsOf(category).map((c) => {
        const wagon = c.vehicles.find((v) => "wagonId" in v);
        const count = wagon && "wagonId" in wagon ? `${wagon.count} Wagen` : "Triebzug";
        // Nur der Anfang des Zuges, sonst wird die Karte zu breit.
        const shown = c.vehicles.map((v) => ("wagonId" in v ? { ...v, count: Math.min(v.count, 2) } : v));
        return card(`fertig-${c.id}`, shown, c.name, count, () => change(draftOf(c.vehicles)), {
          pressed: samePartsAs(parts, c.vehicles),
        });
      }),
    );
  }

  function engines(category: Category) {
    const unit = units.find((u) => u.id === draft.unitId)!;
    const isMultiple = unit.kind === "multipleUnit";
    const cards = units
      .filter((u) => category === "passenger" || u.kind === "locomotive")
      .map((u) =>
        card(
          `trieb-${u.id}`, [{ trainId: u.id }], u.name,
          `${number.format(u.maxPowerKw.value)} kW · ${u.maxSpeedKmh.value} km/h`,
          () => change(withUnit(draft, u.id, catalog)),
          { pressed: u.id === draft.unitId },
        ),
      );
    const stepper = (key: "front" | "rear", text: string, least: number, most: number) => {
      const row = make("div", "schritt");
      const value = draft[key];
      row.append(
        make("span", "", text),
        stepButton(`${key}-weniger`, "−", `${text}: weniger`, { ...draft, [key]: value - 1 }, value > least),
        make("strong", "", String(value)),
        stepButton(`${key}-mehr`, "+", `${text}: mehr`, { ...draft, [key]: value + 1 }, value < most),
      );
      return row;
    };
    const steppers = isMultiple
      ? [stepper("front", "Gekuppelte Züge", 1, unit.maxCoupled?.value ?? 1)]
      : [
          stepper("front", "Loks vorn", 1, MAX_LOCOS.front),
          // Ohne Wagen gibt es kein Hinten.
          ...(draft.groups.length > 0 ? [stepper("rear", "Loks hinten", 0, MAX_LOCOS.rear)] : []),
        ];
    return [...section("Triebfahrzeug", "karten", cards), ...steppers];
  }

  function wagonRows() {
    return draft.groups.map((group, i) => {
      const wagon = wagons.find((w) => w.id === group.wagonId)!;
      const row = make("div", "stand");
      const text = make("div", "text");
      text.append(make("strong", "", `${group.count} × ${wagon.name}`), make("small", "", `für ${wagon.cargo}`));
      const last = draft.groups.length - 1;
      row.append(
        trainPicture(resolveParts([{ ...group, count: 1 }], catalog), 4),
        text,
        stepButton(`w${i}-weniger`, "−", `Ein ${wagon.name} weniger`, withGroup(draft, i, { count: group.count - 1 }), true),
        stepButton(`w${i}-mehr`, "+", `Ein ${wagon.name} mehr`, withGroup(draft, i, { count: group.count + 1 })),
        stepButton(`w${i}-mehr5`, "+5", `Fünf ${wagon.name} mehr`, withGroup(draft, i, { count: group.count + 5 })),
        button(`w${i}-ladung`, group.loaded ? wagon.loadedName : wagon.emptyName, () =>
          change(withGroup(draft, i, { loaded: !group.loaded })), { pressed: group.loaded }),
        button(`w${i}-vor`, "↑", () => change(moveGroup(draft, i, -1)), { label: "Weiter nach vorn", off: i === 0 }),
        button(`w${i}-zurueck`, "↓", () => change(moveGroup(draft, i, 1)), { label: "Weiter nach hinten", off: i === last }),
        button(`w${i}-weg`, "✕", () => change(withGroup(draft, i, { count: 0 })), { label: `${wagon.name} entfernen` }),
      );
      return row;
    });
  }

  function wagonsSection(category: Category) {
    if (units.find((u) => u.id === draft.unitId)!.kind === "multipleUnit") return [];
    const palette = wagons
      .filter((w) => w.category === category)
      .map((w) => {
        const next = withWagons(draft, w.id, FIRST_COUNT[category], catalog);
        const room = w.seats ? `${w.seats.value} Sitzplätze` : `${number.format(w.maxPayloadT.value)} t`;
        return card(
          `neu-${w.id}`, [{ wagonId: w.id, count: 1, loaded: true }], w.name, `${w.cargo} · ${room}`,
          () => change(next),
          { off: !isAllowed(next, catalog) },
        );
      });
    return [
      ...(draft.groups.length > 0 ? section("Wagen, von vorn nach hinten", "staende", wagonRows()) : []),
      ...section("Wagen anhängen", "karten", palette),
    ];
  }

  function ownSection() {
    const trains = ownTrains();
    const row = make("div", "auswahl");
    const name = make("input");
    Object.assign(name, { type: "text", maxLength: MAX_TRAIN_NAME, placeholder: "Name für diesen Zug" });
    name.setAttribute("aria-label", "Name für diesen Zug");
    const parts = partsOf(draft);
    row.append(
      name,
      button("merken", "Diesen Zug merken", () => {
        const fallback = nameOf(resolveParts(parts, catalog)).slice(0, MAX_TRAIN_NAME);
        saveOwnTrains([...trains, { name: name.value.trim() || fallback, parts }]);
        render();
      }, { off: trains.length >= MAX_OWN_TRAINS }),
    );
    const rows = trains.flatMap((train, i) => {
      let facts: string;
      try {
        facts = describeFacts(factsOf(resolveParts(train.parts, catalog)));
      } catch {
        // Ein Fahrzeug dieses Zuges gibt es nicht mehr.
        return [];
      }
      const entry = make("div", "stand");
      const text = make("div", "text");
      text.append(make("strong", "", train.name), make("small", "", facts));
      entry.append(
        text,
        button(`eigen${i}`, "Nehmen", () => change(draftOf(train.parts)), { label: `${train.name} nehmen` }),
        button(`eigen${i}-weg`, "✕", () => {
          saveOwnTrains(trains.filter((_, at) => at !== i));
          render();
        }, { label: `${train.name} vergessen` }),
      );
      return [entry];
    });
    const list = make("div", "staende");
    list.append(...rows);
    return [make("h3", "", "Eigene Züge"), row, list];
  }

  function render() {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset["key"];
    const parts = partsOf(draft);
    const resolved = resolveParts(parts, catalog);
    const facts = factsOf(resolved);
    const problems = problemsOf(resolved);
    showTrain(strip, resolved);
    title.textContent = nameOf(resolved);
    factsLine.textContent = describeFacts(facts);
    const mostM = facts.category === "passenger" ? MAX_PASSENGER_M : MAX_FREIGHT_M;
    gauge.style.setProperty("--anteil", `${Math.min(facts.lengthM / mostM, 1) * 100}%`);
    gauge.textContent = `Länge: ${number.format(facts.lengthM)} von höchstens ${mostM} m`;
    notes.replaceChildren(
      ...problems.map((text) => make("p", "achtung", text)),
      ...(problems.length === 0 ? warningsFor(parts) : []).map((text) => make("p", "hinweis-gelb", text)),
    );
    done.disabled = problems.length > 0;
    for (const node of tabs) node.setAttribute("aria-pressed", String(node.dataset["zugart"] === tab));
    content.replaceChildren(
      ...(tab === "own" ? ownSection() : [...presets(tab), ...engines(tab), ...wagonsSection(tab)]),
    );
    if (focusKey) {
      const again = content.querySelector<HTMLButtonElement>(`[data-key="${focusKey}"]`);
      // Ein gesperrter Knopf kann nicht ausgewählt sein, dann der nächste in derselben Zeile.
      const next = again?.disabled
        ? again.parentElement!.querySelector<HTMLButtonElement>("button:not(:disabled)")
        : again;
      next?.focus({ preventScroll: true });
    }
  }

  for (const node of tabs) {
    node.addEventListener("click", () => {
      tab = node.dataset["zugart"] as Tab;
      if (tab !== "own" && categoryOf(resolveParts(partsOf(draft), catalog)) !== tab) {
        draft = draftOf(presetsOf(tab)[0]!.vehicles);
      }
      render();
    });
  }
  done.addEventListener("click", () => {
    dialogs.close();
    onDone(tidyParts(partsOf(draft)));
  });
  find(dialog, "zurueck").addEventListener("click", dialogs.close);

  return {
    /** Öffnet den Baukasten mit einem Zug; `use` bekommt das Ergebnis bei „Fertig“. */
    open(parts: Part[], use: (parts: Part[]) => void) {
      draft = draftOf(parts);
      tab = categoryOf(resolveParts(parts, catalog));
      onDone = use;
      dialogs.open({ dialog, back: dialogs.close });
      render();
    },
  };
}
