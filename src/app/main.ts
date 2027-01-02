import { createRadio } from "../audio/radio";
import { createSound } from "../audio/sound";
import {
  loadCabs,
  loadConsists,
  loadGraphics,
  loadNetworks,
  loadTracks,
  loadTrains,
  loadWagons,
} from "../data/load";
import { nameOf, resolveParts, type Part } from "../data/formation";
import { searchStations } from "../data/radioStations";
import { buildNetwork, networkStations } from "../data/route";
import type { Command, MenuCommand } from "../input/commands";
import { setupGamepad } from "../input/gamepad";
import { setupKeyboard } from "../input/keyboard";
import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createSceneStage } from "../render/depth/depthScene";
import {
  deleteSlot,
  loadOwnTrains,
  loadRadio,
  loadSettings,
  loadSlots,
  saveOwnTrains,
  saveRadio,
  saveSettings,
  saveSlot,
} from "../storage/db";
import { freeSlot, latestSlot, nextName, SAVE_VERSION, type Save, type SaveMode } from "../storage/saves";
import { applySettings, effectiveParams, type Values } from "../storage/settings";
import { createDebugOverlay } from "../ui/debugOverlay";
import { createDialogs, createQuestion } from "../ui/dialogs";
import { createMessages } from "../ui/messages";
import { createRadioView } from "../ui/radioView";
import { createSavesView, describeWay, formatPlayed } from "../ui/savesView";
import { setupFullscreenButton } from "../ui/screenButtons";
import { fillSelect } from "../ui/trainSelect";
import { setupZoom } from "../ui/zoomButtons";
import { readParts } from "./choice";
import { createFrameLimiter } from "./frameLimit";
import { createMeasurement } from "./measurement";
import { createNewGame } from "./newGame";
import { createRide, type RideBegin, type World } from "./ride";
import { createSettingsScreen } from "./settingsScreen";
import "./style.css";

/** So lange wartet der Hinweis, dass der Ton erst nach einer Bedienung startet. */
const SOUND_HINT_S = 4;
/** Merkt sich über ein Neuladen hinweg, welcher Spielstand weitergeht. */
const RESUME_KEY = "weiter";

/** Das laufende Spiel. Ohne Spiel fährt hinter dem Hauptmenü nur ein Zug als Hintergrund. */
interface Game {
  name: string;
  mode: SaveMode;
  /** null = noch nirgends gespeichert (Start über die Adresse). */
  slot: number | null;
  playedS: number;
  drivenM: number;
  savedAt: Date | null;
}

const isMenuCommand = (command: Command): command is MenuCommand =>
  command.type !== "menu" && command.type.startsWith("menu");

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html`);
  return found as T;
}

async function start() {
  let settings = await loadSettings();
  const params = effectiveParams(settings, new URLSearchParams(location.search));
  const remember = (values: Values) => {
    settings = { ...settings, ...values };
    return saveSettings(settings);
  };
  let slots = await loadSlots();

  const wantedRenderer = params.get("renderer") === "webgl" ? "webgl" : "webgpu";
  const app = await createRenderer(wantedRenderer);
  element("spiel").appendChild(app.canvas);
  const renderer = activeRenderer(app) === "webgpu" ? "WebGPU" : "WebGL";
  element("grafik-aktiv").textContent =
    renderer === "WebGL" && wantedRenderer === "webgpu"
      ? "Aktiv ist WebGL, weil WebGPU hier nicht verfügbar ist."
      : `Aktiv ist ${renderer}.`;

  const { say, hide } = createMessages(element("hinweis"));
  const dialogs = createDialogs();
  const ask = createQuestion(dialogs, element("rueckfrage"));
  const sound = createSound();
  const radio = createRadio(await loadRadio(), {
    onChange: () => radioView.update(),
    save: (chosen) => void saveRadio(chosen),
    say,
  });
  const radioView = createRadioView(element("radio"), radio, searchStations);
  radioView.update();

  const [units, wagons] = [loadTrains(), loadWagons()];
  const world: World = {
    app,
    units,
    wagons,
    consists: loadConsists(),
    cabs: loadCabs(),
    network: buildNetwork(loadNetworks()[0]!, loadTracks()),
    stage: await createSceneStage(loadGraphics()),
    roots: {
      panel: element("pult"),
      strip: element("leiste"),
      guide: element("wegweiser"),
      map: element("karte"),
    },
    sound,
    say,
    send,
    reform: (parts, begin) => replaceRide(parts, begin, false),
  };
  let ownTrains = await loadOwnTrains();

  const settingsScreen = createSettingsScreen({
    dialogs, ask, params, wantedRenderer, sound, radio,
    onApply: (values, changed) => void applyAndStore(values, changed),
  });
  const newGame = createNewGame(
    dialogs, world, params, readParts(params, world),
    {
      get: () => ownTrains,
      async set(trains) {
        ownTrains = trains;
        if (!(await saveOwnTrains(trains))) say("Merken geht nicht: Der Browser lässt es nicht zu", true);
      },
    },
    ({ parts, begin, ...game }) => {
      play({ ...game, playedS: 0, drivenM: 0, savedAt: null }, parts, begin);
      void save();
    },
    (values) => void remember(values),
  );

  // ---------- Spiel und Hintergrund ----------
  let game: Game | null = null;
  let sinceSaveS = 0;
  const background = newGame.read();
  let ride = createRide(world, background.parts, background.begin, true);
  sound.setProfile(ride.sound);

  function replaceRide(parts: Part[], begin: RideBegin, silent: boolean) {
    hide();
    ride.destroy();
    ride = createRide(world, parts, begin, silent);
    sound.setProfile(ride.sound);
    document.body.classList.toggle("titel", silent);
  }

  function play(next: Game, parts: Part[], begin: RideBegin) {
    dialogs.closeAll();
    replaceRide(parts, begin, false);
    game = next;
    sinceSaveS = 0;
  }

  /** `null`, wenn es ein Fahrzeug des Spielstands nicht mehr gibt. */
  const trainName = ({ train }: Save): string | null => {
    try {
      return nameOf(resolveParts(train, world));
    } catch {
      return null;
    }
  };

  function resume(slot: number) {
    const saved = slots[slot];
    if (!saved) return;
    if (trainName(saved) === null || saved.network !== world.network.file.id) {
      say("Den Zug oder die Strecke dieses Spielstands gibt es in dieser Version nicht", true);
      return;
    }
    const { name, mode, playedS, drivenM, journey, lastStation } = saved;
    play(
      { name, mode, slot, playedS, drivenM, savedAt: new Date(saved.savedAt) },
      saved.train,
      { journey, ride: saved.ride, lastStation },
    );
  }

  /** Speichert auf den Platz des Spiels. `false`, wenn der Browser es nicht zulässt. */
  async function save(): Promise<boolean> {
    if (!game || game.slot === null) return false;
    const { slot, name, mode, playedS, drivenM } = game;
    const now = new Date();
    const saved: Save = {
      version: SAVE_VERSION,
      name,
      mode,
      savedAt: now.toISOString(),
      playedS,
      drivenM,
      lastStation: ride.lastStation,
      train: ride.parts,
      network: world.network.file.id,
      ...ride.snapshot(),
    };
    sinceSaveS = 0;
    if (!(await saveSlot(slot, saved))) {
      say("Speichern geht nicht: Der Browser lässt es nicht zu", true);
      return false;
    }
    slots[slot] = saved;
    if (game?.slot === slot) game.savedAt = now;
    return true;
  }

  /** Spielt ab jetzt auf einem neuen Platz weiter; der alte Stand bleibt, wie er war. */
  async function saveAsNew(): Promise<boolean> {
    const slot = freeSlot(slots);
    if (!game) return false;
    if (slot === null) {
      say("Alle zehn Plätze sind belegt. Im Hauptmenü unter „Spiel laden“ kannst du löschen", true);
      return false;
    }
    game = { ...game, slot, name: nextName(slots, game.name.replace(/ \d+$/, "")) };
    return save();
  }

  // ---------- Hauptmenü ----------
  const savesView = createSavesView(
    dialogs, element("laden"), element("weitergeben"), element("einfuegen"),
    {
      ask,
      trainName: (saved) => trainName(saved) ?? "unbekannter Zug",
      slots: () => slots,
      onLoad: resume,
      async onDelete(slot) {
        if (await deleteSlot(slot)) slots[slot] = null;
        else say("Löschen geht nicht: Der Browser lässt es nicht zu", true);
        showContinue();
      },
      async onImport(slot, saved) {
        const used = slots.some((s) => s?.name === saved.name);
        const renamed = used
          ? { ...saved, name: nextName(slots, saved.name.replace(/ \d+$/, "").slice(0, 36)) }
          : saved;
        if (!(await saveSlot(slot, renamed))) return false;
        slots[slot] = renamed;
        showContinue();
        return true;
      },
    },
  );

  const continueButton = element<HTMLButtonElement>("fortfahren");
  function showContinue() {
    const slot = latestSlot(slots);
    continueButton.hidden = slot === null;
    if (slot === null) return;
    const saved = slots[slot]!;
    continueButton.querySelector("small")!.textContent = `${saved.name} · ${describeWay(saved)}`;
  }
  function openTitle() {
    showContinue();
    dialogs.closeAll();
    dialogs.open({ dialog: element("titel"), back: () => {} });
  }
  continueButton.addEventListener("click", () => resume(latestSlot(slots)!));
  element("neu-auf").addEventListener("click", () => newGame.open(slots));
  element("laden-auf").addEventListener("click", async () => {
    // Inzwischen kann ein anderer Tab gespeichert haben.
    slots = await loadSlots();
    savesView.open();
  });
  element("titel-einstellungen").addEventListener("click", settingsScreen.open);

  // ---------- Pause ----------
  const targetSelect = element<HTMLSelectElement>("pause-ziel");
  const pauseInfo = element("pause-info");
  const stationNames = networkStations(world.network).map((s) => s.station.name);
  function showPause() {
    if (!game) return;
    const time = game.savedAt?.toLocaleTimeString("de-DE", { timeStyle: "short" });
    pauseInfo.textContent = [
      game.name,
      `${formatPlayed(game.playedS)} gespielt`,
      time ? `gespeichert um ${time}` : "noch nicht gespeichert",
    ].join(" · ");
    fillSelect(targetSelect, [
      ...(ride.target ? [] : [{ value: "", label: "Ziel: keins" }]),
      ...stationNames.map((name) => ({ value: name, label: `Ziel: ${name}` })),
    ]);
    targetSelect.value = ride.target ?? "";
  }
  function openPause() {
    showPause();
    dialogs.open({ dialog: element("pause"), back: dialogs.closeAll });
  }
  element("weiterfahren").addEventListener("click", dialogs.closeAll);
  const reportSaved = async (work: Promise<boolean>) => {
    if (!(await work) || !game) return;
    say(`Gespeichert: ${game.name}`);
    showPause();
  };
  element("speichern").addEventListener("click", () =>
    void reportSaved(game?.slot === null ? saveAsNew() : save()),
  );
  element("neu-speichern").addEventListener("click", () => void reportSaved(saveAsNew()));
  targetSelect.addEventListener("change", () => {
    if (!targetSelect.value || targetSelect.value === ride.target) return;
    ride.chooseTarget(targetSelect.value);
    showPause();
  });
  element("wenden").addEventListener("click", () => {
    if (ride.turnAround()) dialogs.closeAll();
  });
  element("pause-einstellungen").addEventListener("click", settingsScreen.open);
  element("zum-hauptmenue").addEventListener("click", async () => {
    const lost =
      game?.slot === null
        ? "Diese Probefahrt ist nicht gespeichert. Trotzdem aufhören?"
        : "Speichern geht nicht. Trotzdem aufhören? Alles seit dem letzten Speichern geht verloren.";
    if (!(await save()) && !(await ask(lost, "Aufhören"))) return;
    game = null;
    const next = newGame.read();
    replaceRide(next.parts, next.begin, true);
    openTitle();
  });

  // ---------- Einstellungen ----------
  async function applyAndStore(values: Values, changed: string[]) {
    const next = applySettings(location.href, values, changed, await remember(values));
    if (!next.reload) {
      history.replaceState(null, "", next.href);
      return;
    }
    if (game && (await save())) sessionStorage.setItem(RESUME_KEY, String(game.slot));
    location.assign(next.href);
  }
  const measurement = createMeasurement(
    dialogs,
    { button: element("messen"), result: element("messergebnis") },
    say,
    settingsScreen.hasChanges,
    () => `${renderer}, ${ride.wagonCount} Wagen`,
  );

  // ---------- Eingabe ----------
  function send(command: Command) {
    if (command.type === "menu") {
      if (measurement.isRunning) measurement.cancel();
      else if (dialogs.isOpen) dialogs.back();
      else openPause();
    } else if (command.type === "horn") {
      // Loslassen gilt immer, sonst tönt es nach einer Pause weiter.
      sound.setHorn(command.on && game !== null && !dialogs.isOpen);
    } else if (isMenuCommand(command)) dialogs.handle(command);
    else if (dialogs.isOpen || !game) return;
    else if (command.type === "radioToggle") radio.toggle();
    else if (command.type === "radioStep") radio.step(command.dir);
    else ride.command(command);
  }
  const isBlocked = () => dialogs.isOpen || game === null;
  const keyboard = setupKeyboard(send, isBlocked);
  const gamepad = setupGamepad(send, isBlocked);
  element("karte-auf").addEventListener("click", () => send({ type: "map" }));
  element("menue-auf").addEventListener("click", () => send({ type: "menu" }));
  setupZoom(element("zoom"), element("spiel"), send);
  setupFullscreenButton(element<HTMLButtonElement>("vollbild"));
  setupFullscreenButton(element<HTMLButtonElement>("titel-vollbild"));
  document.addEventListener("visibilitychange", () => {
    // Am Handy kommt man nach dem Wechseln der App nicht immer zurück.
    if (document.hidden && settingsScreen.autosaveS > 0) void save();
  });

  // ---------- Bildschleife ----------
  const overlay = createDebugOverlay(element("debug"));
  let soundHintS = SOUND_HINT_S;
  app.ticker.add((ticker) => {
    const frameS = ticker.elapsedMS / 1000;
    measurement.update(frameS);
    keyboard.update(frameS);
    gamepad.update(frameS);
    // Im Menü steht die Fahrt still; hinter dem Hauptmenü geht es weiter.
    const paused = game !== null && dialogs.isOpen;
    const movedM = ride.update(frameS, paused, game === null || paused);
    if (game && !paused) {
      game.playedS += frameS;
      game.drivenM += movedM;
      sinceSaveS += frameS;
      if (settingsScreen.autosaveS > 0 && sinceSaveS >= settingsScreen.autosaveS) void save();
      if (soundHintS > 0 && !sound.isRunning && !settingsScreen.isMuted) {
        soundHintS -= frameS;
        if (soundHintS <= 0) say("Einmal klicken oder tippen, dann ist der Ton an");
      }
    }
    overlay.update(frameS, () => [`${renderer} · ${ride.details}`]);
  });
  const limiter = createFrameLimiter();
  app.ticker.lastTime = performance.now();
  const nextFrame = (nowMs: number) => {
    requestAnimationFrame(nextFrame);
    // Gemessen wird ohne Begrenzung.
    limiter.limitFps = measurement.isRunning ? 0 : settingsScreen.maxFps;
    if (limiter.shouldDraw(nowMs)) app.ticker.update(nowMs);
  };

  // ---------- Los ----------
  const resumed = sessionStorage.getItem(RESUME_KEY);
  sessionStorage.removeItem(RESUME_KEY);
  if (resumed !== null && slots[Number(resumed)]) {
    resume(Number(resumed));
    openPause();
  } else if (params.has("sofort")) {
    // Zum Ausprobieren per Link: gleich losfahren, ohne einen Platz zu belegen.
    const { parts, begin, mode } = newGame.read();
    play({ name: "Probefahrt", mode, slot: null, playedS: 0, drivenM: 0, savedAt: null }, parts, begin);
  } else openTitle();
  element("startbild").remove();
  requestAnimationFrame(nextFrame);
}

start().catch((error: unknown) => {
  element("startbild").textContent = `Start fehlgeschlagen: ${String(error)}`;
});
