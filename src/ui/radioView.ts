/** Radio im Menü: eigene Sender, an/aus und Suche im Verzeichnis. Wirkt sofort. */
import type { Radio } from "../audio/radio";
import type { RadioStation } from "../data/radioStations";
import { make } from "./dom";

export function createRadioView(
  root: HTMLElement,
  radio: Radio,
  search: (words: string) => Promise<RadioStation[]>,
) {
  const button = (text: string, onClick: () => void, label = "") => {
    const node = make("button", "", text);
    node.type = "button";
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", onClick);
    return node;
  };

  const toggle = button("", () => radio.toggle());
  const own = make("div", "sender");
  const words = make("input");
  Object.assign(words, { type: "search", placeholder: "Sendername oder https-Adresse" });
  words.setAttribute("aria-label", "Sender suchen");
  const results = make("div", "sender");
  const note = make("p");

  const show = async (wanted: string) => {
    results.replaceChildren();
    note.textContent = "Suche …";
    try {
      const stations = await search(wanted);
      note.textContent = stations.length > 0 ? "Antippen fügt hinzu:" : "Nichts gefunden.";
      results.replaceChildren(
        ...stations.map((station) => {
          const entry = button(`+ ${station.name}`, () => {
            radio.add(station);
            entry.remove();
          });
          return entry;
        }),
      );
    } catch (error) {
      note.textContent = (error as Error).message;
    }
  };
  const searchNow = () => void (words.value.trim() && show(words.value.trim()));
  words.addEventListener("keydown", (event) => {
    if (event.key === "Enter") searchNow();
  });

  const searchRow = make("div", "auswahl");
  searchRow.append(
    words,
    button("Suchen", searchNow),
    button("Beliebte aus Deutschland", () => void show("")),
  );
  root.append(toggle, own, searchRow, note, results);

  return {
    update() {
      toggle.textContent = radio.isOn ? "Radio ausschalten" : "Radio einschalten";
      toggle.setAttribute("aria-pressed", String(radio.isOn));
      toggle.disabled = radio.stations.length === 0;
      own.replaceChildren(
        ...radio.stations.flatMap((station, i) => {
          const pick = button(station.name, () => radio.select(i));
          pick.setAttribute("aria-pressed", String(radio.isOn && station === radio.current));
          const pair = make("span", "paar");
          pair.append(pick, button("✕", () => radio.remove(i), `${station.name} entfernen`));
          return pair;
        }),
      );
    },
  };
}
