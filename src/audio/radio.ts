/** Internetradio: spielt einen Sender aus der eigenen Liste. */
import { MAX_STATIONS, type RadioChoice, type RadioStation } from "../data/radioStations";
import { loudness } from "./volumes";

interface Hooks {
  /** Nach jeder Änderung, zum Auffrischen der Anzeige. */
  onChange: () => void;
  save: (choice: RadioChoice) => void;
  say: (text: string) => void;
}

export function createRadio(choice: RadioChoice, volume: number, { onChange, save, say }: Hooks) {
  let { stations, index } = choice;
  let isOn = false;
  const player = new Audio();
  player.preload = "none";
  player.volume = loudness(volume);

  const current = (): RadioStation | undefined => stations[index];

  function stop() {
    isOn = false;
    player.pause();
    // Sonst lädt der Browser den Sender im Hintergrund weiter.
    player.removeAttribute("src");
    player.load();
  }

  async function play(quiet = false) {
    const station = current();
    if (!station) {
      say("Noch kein Radiosender: im Menü unter „Ton“ einen hinzufügen");
      return;
    }
    isOn = true;
    player.src = station.url;
    if (!quiet) say(`Radio: ${station.name}`);
    try {
      await player.play();
    } catch (error) {
      // Abgebrochen heißt: Inzwischen wurde umgeschaltet.
      const { name } = error as DOMException;
      if (name === "AbortError" || current() !== station) return;
      stop();
      say(
        name === "NotAllowedError"
          ? "Der Browser erlaubt Ton erst nach einem Klick oder Tastendruck"
          : `${station.name} ist gerade nicht erreichbar`,
      );
    }
    onChange();
  }

  function update() {
    save({ stations, index });
    onChange();
  }

  function select(next: number) {
    index = next;
    void play();
    update();
  }

  document.addEventListener("visibilitychange", () => {
    if (!isOn) return;
    if (document.hidden) player.pause();
    else void play(true);
  });

  return {
    get stations() {
      return stations;
    },
    get current() {
      return current();
    },
    get isOn() {
      return isOn;
    },
    setVolume(percent: number) {
      player.volume = loudness(percent);
    },
    toggle() {
      if (isOn) {
        stop();
        say("Radio aus");
      } else void play();
      onChange();
    },
    /** Nächster oder voriger Sender; ist das Radio aus, geht erst der letzte wieder an. */
    step(dir: 1 | -1) {
      if (!isOn) void play();
      else select((index + dir + stations.length) % stations.length);
    },
    select,
    add(station: RadioStation) {
      if (stations.some((s) => s.url === station.url)) return;
      if (stations.length >= MAX_STATIONS) {
        say(`Mehr als ${MAX_STATIONS} Sender passen nicht in die Liste`);
        return;
      }
      stations = [...stations, station];
      update();
    },
    remove(at: number) {
      if (isOn && at === index) stop();
      stations = stations.filter((_, i) => i !== at);
      if (at < index || index >= stations.length) index = Math.max(index - 1, 0);
      update();
    },
  };
}

export type Radio = ReturnType<typeof createRadio>;
