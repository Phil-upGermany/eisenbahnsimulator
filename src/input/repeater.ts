import { ACTIONS, type ActionName, type Send } from "./commands";

const DELAY_S = 0.35;
const INTERVAL_S = 0.12;

/** Merkt sich gehaltene Tasten und wiederholt sie in gleichem Takt. */
export function createRepeater(send: Send) {
  const held = new Map<string, { name: ActionName; waitS: number }>();

  return {
    press(source: string, name: ActionName) {
      if (held.has(source)) return;
      held.set(source, { name, waitS: DELAY_S });
      send(ACTIONS[name].command(true));
    },
    release(source: string) {
      held.delete(source);
    },
    releaseAll() {
      held.clear();
    },
    update(dtS: number) {
      for (const entry of held.values()) {
        if (!ACTIONS[entry.name].repeat) continue;
        entry.waitS -= dtS;
        if (entry.waitS > 0) continue;
        entry.waitS = INTERVAL_S;
        send(ACTIONS[entry.name].command(false));
      }
    },
  };
}
