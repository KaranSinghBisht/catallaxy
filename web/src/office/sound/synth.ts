import type { SoundEvent } from "./events";

/**
 * The office's sounds, synthesized with the Web Audio API: no audio files. Every sound is short and quiet,
 * through one compressor, so a burst of payments at 16× stays pleasant.
 */

interface Tone {
  readonly freq: number;
  readonly type: OscillatorType;
  readonly at: number;
  readonly decay: number;
  readonly gain: number;
  readonly glideTo?: number;
}

let context: AudioContext | null = null;
let output: AudioNode | null = null;

/** The audio context, created on first use. Call it from a click first: browsers start audio only after one. */
export function unlockAudio(): AudioContext | null {
  if (typeof window === "undefined" || typeof window.AudioContext !== "function") return null;
  if (context === null) {
    context = new window.AudioContext();
    const volume = context.createGain();
    volume.gain.value = 0.22;
    const limiter = context.createDynamicsCompressor();
    volume.connect(limiter).connect(context.destination);
    output = volume;
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

function tone(ctx: AudioContext, out: AudioNode, { freq, type, at, decay, gain, glideTo }: Tone): void {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (glideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.008 + decay);
  osc.connect(amp).connect(out);
  osc.start(at);
  osc.stop(at + decay + 0.05);
}

/** A wooden knock: a filtered burst of noise over a low thump. */
function knock(ctx: AudioContext, out: AudioNode, at: number): void {
  const length = Math.floor(ctx.sampleRate * 0.06);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  const amp = ctx.createGain();
  amp.gain.value = 0.9;
  noise.connect(filter).connect(amp).connect(out);
  noise.start(at);
  tone(ctx, out, { freq: 140, type: "sine", at, decay: 0.12, gain: 0.7, glideTo: 90 });
}

/** Louder for more money, within a narrow range: 0.01 HBAR to 1 HBAR and above. */
const coinGain = (tinybars: number): number => 0.12 + 0.18 * Math.min(Math.max(Math.log10(Math.max(tinybars, 1) / 1e6) / 2, 0), 1);

function coin(ctx: AudioContext, out: AudioNode, at: number, event: Extract<SoundEvent, { kind: "coin" }>): void {
  const lift = event.to === "mind" ? 1 : 0.84;
  const gain = coinGain(event.amount);
  tone(ctx, out, { freq: 2093 * lift, type: "sine", at, decay: 0.09, gain });
  tone(ctx, out, { freq: 3136 * lift, type: "sine", at: at + 0.012, decay: 0.07, gain: gain * 0.6 });
}

function score(ctx: AudioContext, out: AudioNode, at: number, paid: boolean): void {
  if (!paid) {
    tone(ctx, out, { freq: 196, type: "triangle", at, decay: 0.35, gain: 0.4, glideTo: 147 });
    return;
  }
  tone(ctx, out, { freq: 1047, type: "sine", at, decay: 0.4, gain: 0.3 });
  tone(ctx, out, { freq: 1319, type: "sine", at: at + 0.07, decay: 0.45, gain: 0.26 });
}

export function play(ctx: AudioContext, event: SoundEvent, delay: number): void {
  const out = output;
  if (out === null) return;
  const at = ctx.currentTime + delay;
  switch (event.kind) {
    case "gavel":
      knock(ctx, out, at);
      return;
    case "coin":
      coin(ctx, out, at, event);
      return;
    case "score":
      score(ctx, out, at, event.paid && !event.void);
      return;
    case "bankrupt":
      tone(ctx, out, { freq: 220, type: "triangle", at, decay: 0.6, gain: 0.35, glideTo: 98 });
      return;
    case "birth":
      [659, 784, 1047].forEach((freq, n) => tone(ctx, out, { freq, type: "sine", at: at + n * 0.06, decay: 0.25, gain: 0.2 }));
      return;
  }
}
