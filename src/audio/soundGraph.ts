/** Erzeugt alle Geräusche im Browser aus Rauschen und Tönen, ohne Aufnahmen. */
import type { Levels, SoundProfile, Tone } from "./levels";
import { loudness, SOUND_GROUPS, type SoundGroup, type Volumes } from "./volumes";

/** So schnell folgen Lautstärke und Tonhöhe einem neuen Wert. */
const GLIDE_S = 0.06;
const HORN_GAIN = 0.8;
/** Etwas Luft nach oben, damit nichts übersteuert, wenn alles zugleich ertönt. */
const HEADROOM = 0.85;

export function createSoundGraph(ctx: BaseAudioContext, profile: SoundProfile) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(limiter);

  const groups = Object.fromEntries(
    SOUND_GROUPS.map((name) => {
      const group = ctx.createGain();
      group.connect(master);
      return [name, group];
    }),
  ) as Record<SoundGroup, GainNode>;

  // Zwei Sekunden Rauschen in Schleife, gemeinsam für alles, was rauscht.
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  const sources: AudioScheduledSourceNode[] = [];
  const glide = (param: AudioParam, value: number, seconds = GLIDE_S) =>
    param.setTargetAtTime(value, ctx.currentTime, seconds);

  const silent = (group: SoundGroup) => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(groups[group]);
    return gain;
  };

  /** Gefiltertes Rauschen. */
  function createNoise(group: SoundGroup, type: BiquadFilterType, q: number, rate = 1) {
    const gain = silent(group);
    const filter = new BiquadFilterNode(ctx, { type, Q: q });
    const source = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate: rate });
    source.connect(filter).connect(gain);
    source.start(0, Math.random() * 2);
    sources.push(source);
    return (tone: Tone) => {
      glide(gain.gain, tone.gain);
      glide(filter.frequency, tone.hz);
    };
  }

  /** Klang aus mehreren Schwingungen: [Vielfaches der Tonhöhe, Anteil]. */
  function createTones(group: SoundGroup, type: OscillatorType, parts: [number, number][], maxHz: number) {
    const gain = silent(group);
    const filter = new BiquadFilterNode(ctx, { type: "lowpass", frequency: maxHz });
    filter.connect(gain);
    const oscillators = parts.map(([multiple, share]) => {
      const oscillator = new OscillatorNode(ctx, { type });
      oscillator.connect(new GainNode(ctx, { gain: share })).connect(filter);
      oscillator.start();
      sources.push(oscillator);
      return { oscillator, multiple };
    });
    return (tone: Tone, seconds = GLIDE_S) => {
      glide(gain.gain, tone.gain, seconds);
      for (const { oscillator, multiple } of oscillators) {
        glide(oscillator.frequency, tone.hz * multiple, 0.03);
      }
    };
  }

  const motor = createTones("antrieb", "triangle", [[1, 0.6], [2, 0.25], [0.5, 0.3]], 3000);
  const hum = createTones("antrieb", "sine", [[1, 0.7], [2, 0.3]], 1000);
  const roll = createNoise("rollen", "lowpass", 0.5);
  const rumble = createNoise("rollen", "lowpass", 1, 0.5);
  const hiss = createNoise("bremsen", "highpass", 0.5);
  const brakeSqueal = createTones("bremsen", "sine", [[1, 0.6], [1.49, 0.4]], 8000);
  const curveSqueal = createNoise("umgebung", "bandpass", 40);
  const passing = createNoise("umgebung", "lowpass", 0.7);
  const horn = profile.hornHz.map((hz) => ({ hz, play: createTones("horn", "sawtooth", [[1, 0.5], [1.005, 0.3]], 2600) }));

  /** Ein Schlag, z. B. ein Drehgestell auf einer Weiche. */
  function knock(afterS: number, strength: number) {
    const at = ctx.currentTime + afterS;
    const gain = silent("rollen");
    gain.gain.setValueAtTime(strength, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
    const filter = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 420, Q: 0.8 });
    const source = new AudioBufferSourceNode(ctx, { buffer: noise });
    source.connect(filter).connect(gain);
    source.start(at, Math.random(), 0.15);
    source.onended = () => gain.disconnect();
  }

  function beep(afterS: number, type: OscillatorType, hz: number, seconds: number, volume: number) {
    const at = ctx.currentTime + afterS;
    const gain = silent("horn");
    gain.gain.setValueAtTime(volume, at);
    // Kurz ausklingen lassen, sonst knackt es.
    gain.gain.setTargetAtTime(0, at + seconds - 0.04, 0.012);
    const tone = new OscillatorNode(ctx, { type, frequency: hz });
    tone.connect(gain);
    tone.start(at);
    tone.stop(at + seconds + 0.05);
    tone.onended = () => gain.disconnect();
  }

  return {
    /** Beendet alles; danach ist diese Klangerzeugung unbrauchbar. */
    stop() {
      for (const source of sources) source.stop();
      limiter.disconnect();
    },
    setVolumes(volumes: Volumes, muted: boolean) {
      glide(master.gain, muted ? 0 : loudness(volumes.gesamt) * HEADROOM);
      for (const name of SOUND_GROUPS) glide(groups[name].gain, loudness(volumes[name]));
    },
    update(levels: Levels, hornOn: boolean) {
      motor(levels.motor);
      hum(levels.hum, 0.5);
      roll(levels.roll);
      rumble({ gain: levels.roll.gain * 0.8, hz: 90 });
      hiss(levels.hiss);
      brakeSqueal(levels.brakeSqueal);
      // Sehr schmal gefiltert bleibt vom Rauschen wenig übrig, deshalb verstärkt.
      curveSqueal({ ...levels.curveSqueal, gain: levels.curveSqueal.gain * 18 });
      passing(levels.passing);
      for (const { hz, play } of horn) play({ gain: hornOn ? HORN_GAIN / horn.length : 0, hz }, 0.04);
    },
    /** Drehgestelle auf einer Weiche: je zwei Radsätze kurz hintereinander. */
    clack(bogies: number, speedMps: number) {
      const gapS = Math.min(2.5 / Math.max(speedMps, 1), 0.5);
      const strength = 1.2 + Math.min(speedMps / 40, 1) * 2;
      for (let i = 0; i < Math.min(bogies, 3); i++) {
        knock(i * 0.03, strength);
        knock(i * 0.03 + gapS, strength * 0.8);
      }
    },
    /** Kurzer Warnton, z. B. bei einer Zwangsbremsung. */
    warn() {
      for (const afterS of [0, 0.25, 0.5]) beep(afterS, "square", 880, 0.15, 0.25);
    },
    /** Sanfter Hinweiston, wenn ein Vorsignal Halt ankündigt. */
    remind() {
      beep(0, "sine", 660, 0.18, 0.5);
      beep(0.22, "sine", 520, 0.3, 0.5);
    },
  };
}

export type SoundGraph = ReturnType<typeof createSoundGraph>;
