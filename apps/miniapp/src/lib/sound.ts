/** Tiny synthesized UI sounds via WebAudio — no audio files to download. */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(v: boolean) { enabled = v; }

function audio(): AudioContext | null {
  if (!enabled) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function blip(freq: number, duration: number, type: OscillatorType, gain: number) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, a.currentTime);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, a.currentTime + duration);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + duration);
  osc.connect(g).connect(a.destination);
  osc.start();
  osc.stop(a.currentTime + duration);
}

export const sfx = {
  tap: () => blip(900, 0.05, 'triangle', 0.04),
  card: () => blip(420, 0.09, 'triangle', 0.06),
  success: () => { blip(660, 0.12, 'sine', 0.05); setTimeout(() => blip(990, 0.16, 'sine', 0.05), 90); },
};

/* ---------- Sound reactions (heard by everyone at the table) ---------- */

function tone(a: AudioContext, at: number, freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number; lowpass?: number; vibrato?: number } = {}) {
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(freq, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  if (opts.vibrato) {
    const lfo = a.createOscillator();
    const lg = a.createGain();
    lfo.frequency.value = 6;
    lg.gain.value = opts.vibrato;
    lfo.connect(lg).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur);
  }
  const peak = opts.gain ?? 0.08;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.015);
  g.gain.setValueAtTime(peak, t + Math.max(0.02, dur - 0.08));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = osc.connect(g);
  if (opts.lowpass) {
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = opts.lowpass;
    node = node.connect(f);
  }
  node.connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(a: AudioContext, at: number, dur: number, opts: { type?: BiquadFilterType; freq?: number; gain?: number } = {}) {
  const t = a.currentTime + at;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.value = opts.freq ?? 2000;
  const g = a.createGain();
  g.gain.setValueAtTime(opts.gain ?? 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

const N = (semis: number) => 440 * Math.pow(2, semis / 12);

const SOUND_EMOTES: Record<string, (a: AudioContext) => void> = {
  'snd:applause': (a) => { for (let i = 0; i < 34; i++) noise(a, Math.random() * 1.6, 0.05 + Math.random() * 0.04, { freq: 1400 + Math.random() * 1800, gain: 0.08 + Math.random() * 0.08 }); },
  'snd:laugh': (a) => { [0, 0.18, 0.36, 0.54, 0.72].forEach((at, i) => tone(a, at, 330 - i * 18, 0.13, { type: 'sawtooth', gain: 0.06, to: 260 - i * 15, lowpass: 1100 })); },
  'snd:fanfare': (a) => {
    [[0, 3], [0.14, 7], [0.28, 10], [0.42, 15]].forEach(([at, s]) => tone(a, at!, N(s!), 0.16, { type: 'square', gain: 0.045, lowpass: 2600 }));
    tone(a, 0.6, N(15), 0.7, { type: 'square', gain: 0.05, lowpass: 2600, vibrato: 5 });
    tone(a, 0.6, N(10), 0.7, { type: 'square', gain: 0.03, lowpass: 2000 });
  },
  'snd:drum': (a) => {
    tone(a, 0, 150, 0.16, { type: 'sine', gain: 0.25, to: 55 });
    tone(a, 0.2, 130, 0.16, { type: 'sine', gain: 0.25, to: 50 });
    noise(a, 0.42, 0.6, { type: 'highpass', freq: 6500, gain: 0.14 });
  },
  'snd:trombone': (a) => {
    [[0, -14], [0.38, -15], [0.76, -16]].forEach(([at, s]) => tone(a, at!, N(s!), 0.34, { type: 'sawtooth', gain: 0.07, lowpass: 900 }));
    tone(a, 1.14, N(-17), 1.1, { type: 'sawtooth', gain: 0.07, lowpass: 900, vibrato: 4 });
  },
  'snd:boom': (a) => {
    tone(a, 0, 90, 0.9, { type: 'sine', gain: 0.35, to: 28 });
    noise(a, 0, 0.8, { type: 'lowpass', freq: 500, gain: 0.3 });
  },
  'snd:whistle': (a) => {
    tone(a, 0, 900, 0.25, { type: 'sine', gain: 0.07, to: 2100 });
    tone(a, 0.34, 1900, 0.5, { type: 'sine', gain: 0.07, to: 1000 });
  },
  'snd:magic': (a) => {
    [12, 16, 19, 24, 28, 31, 36].forEach((s, i) => tone(a, i * 0.06, N(s), 0.5, { type: 'sine', gain: 0.04 }));
    noise(a, 0, 0.9, { type: 'highpass', freq: 8000, gain: 0.04 });
  },
};

/** Plays a sound reaction (respects the sound setting). */
export function playSoundEmote(id: string) {
  const a = audio();
  const play = SOUND_EMOTES[id];
  if (a && play) play(a);
}
