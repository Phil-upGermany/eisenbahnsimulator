/** Einstellbare Lautstärken in Prozent. */

/** Geräuschgruppen, die das Spiel selbst erzeugt. */
export const SOUND_GROUPS = ["antrieb", "rollen", "bremsen", "horn", "umgebung"] as const;
export type SoundGroup = (typeof SOUND_GROUPS)[number];

export const VOLUME_NAMES = ["gesamt", ...SOUND_GROUPS, "radio"] as const;
export type VolumeName = (typeof VOLUME_NAMES)[number];
export type Volumes = Record<VolumeName, number>;

/** Name in den gespeicherten Einstellungen und in der Adresse. */
export const volumeParam = (name: VolumeName) => `ton-${name}`;

const DEFAULTS: Volumes = {
  gesamt: 70,
  antrieb: 80,
  rollen: 80,
  bremsen: 80,
  horn: 80,
  umgebung: 80,
  radio: 50,
};

/** Fehlt ein Wert oder ist er unbrauchbar, gilt der Standard. */
export function readVolumes(get: (param: string) => string | null): Volumes {
  const volumes = { ...DEFAULTS };
  for (const name of VOLUME_NAMES) {
    const text = get(volumeParam(name));
    const value = Number(text);
    if (text && value >= 0 && value <= 100) volumes[name] = Math.round(value);
  }
  return volumes;
}

/** Das Ohr hört nicht gleichmäßig: Halb aufgedreht soll auch halb so laut klingen. */
export const loudness = (percent: number) => (percent / 100) ** 2;
