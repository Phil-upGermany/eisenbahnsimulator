import { ACTIONS, type Action, type ActionName, type Send } from "./commands";

const DELAY_S = 0.35;
const INTERVAL_S = 0.12;

/** Merkt sich gehaltene Tasten und wiederholt sie in gleichem Takt. */
export function createRepeater(send: Send) {
  const held = new Map<string, { name: ActionName; waitS: number }>();
  const release = (source: string) => {
    const entry = held.get(source);
    if (!entry) return;
    held.delete(source);
    const { released }: Action = ACTIONS[entry.name];
    if (released) send(released);
  };

  return {
    press(source: string, name: ActionName) {
      if (held.has(source)) return;
      held.set(source, { name, waitS: DELAY_S });
      send(ACTIONS[name].command(true));
    },
    release,
    releaseAll() {
      for (const source of [...held.keys()]) release(source);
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
