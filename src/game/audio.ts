// Every sound is made here from oscillators and noise and connected to the
// kit's output, so volume, mute and pause just work.
//
// The bed is a slow drone in A minor with a hum that follows how much beam is
// in the room; it brightens with every lock lit and every room passed.
import type { Kit } from '../platform/kit/types';

export type SoundName = 'turn' | 'turnBack' | 'undo' | 'deny' | 'lock' | 'wrong' | 'solved' | 'gate' | 'door' | 'eye'
  | 'hurt' | 'dispel' | 'step' | 'win' | 'lose' | 'enter' | 'shade'
  | 'flare' | 'eclipse' | 'ember' | 'seal' | 'surge' | 'scorch';

export interface SoundState {
  /** 0 to 1: how far through the eight rooms. */
  depth: number;
  /** 0 to 1: how much of the room's beam is laid down. */
  beam: number;
  /** 0 to 1: how near the closest shade is. */
  danger: number;
  /** 0 to 1: how low the lantern oil is. */
  low: number;
}

export interface Sound {
  update(dt: number, state: SoundState): void;
  play(name: SoundName): void;
}

const A = 110;
const note = (n: number): number => A * Math.pow(2, n / 12);
const CHORDS: number[][] = [[0, 7, 12, 15], [-4, 3, 8, 12], [-7, 0, 5, 9], [-2, 5, 10, 14]];

export function createSound(kit: Kit): Sound {
  const { ctx, out } = kit.audio;
  const dry = ctx.createGain();
  dry.connect(out);

  const seconds = 3;
  const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.6);
  }
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.45;
  reverb.connect(wet).connect(out);
  const send = ctx.createGain();
  send.connect(reverb);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i += 1) nd[i] = Math.random() * 2 - 1;

  // Room tone: low filtered air.
  const air = ctx.createBufferSource();
  air.buffer = noise;
  air.loop = true;
  const airFilter = ctx.createBiquadFilter();
  airFilter.type = 'lowpass';
  airFilter.frequency.value = 260;
  const airGain = ctx.createGain();
  airGain.gain.value = 0.07;
  air.connect(airFilter).connect(airGain).connect(dry);
  air.start();

  // The pad: four voices that glide from chord to chord.
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 500;
  padFilter.Q.value = 0.6;
  const padGain = ctx.createGain();
  padGain.gain.value = 0.05;
  padFilter.connect(padGain);
  padGain.connect(dry);
  padGain.connect(send);
  const voices: OscillatorNode[] = [];
  for (let i = 0; i < 4; i += 1) {
    const osc = ctx.createOscillator();
    osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
    osc.frequency.value = note(CHORDS[0][i]);
    osc.detune.value = (i - 1.5) * 6;
    const g = ctx.createGain();
    g.gain.value = i === 0 ? 0.5 : 0.3;
    osc.connect(g).connect(padFilter);
    osc.start();
    voices.push(osc);
  }

  // The beam's hum: a pure low tone with a shimmer above it.
  const hum = ctx.createOscillator();
  hum.type = 'sine';
  hum.frequency.value = note(-12);
  const shimmer = ctx.createOscillator();
  shimmer.type = 'sine';
  shimmer.frequency.value = note(19);
  const shimmerGain = ctx.createGain();
  shimmerGain.gain.value = 0.18;
  const humGain = ctx.createGain();
  humGain.gain.value = 0;
  hum.connect(humGain);
  shimmer.connect(shimmerGain).connect(humGain);
  humGain.connect(dry);
  humGain.connect(send);
  hum.start();
  shimmer.start();

  // Danger: a breathy whisper that swells as shades close in.
  const whisper = ctx.createBufferSource();
  whisper.buffer = noise;
  whisper.loop = true;
  whisper.playbackRate.value = 0.6;
  const whisperFilter = ctx.createBiquadFilter();
  whisperFilter.type = 'bandpass';
  whisperFilter.frequency.value = 900;
  whisperFilter.Q.value = 3;
  const whisperGain = ctx.createGain();
  whisperGain.gain.value = 0;
  whisper.connect(whisperFilter).connect(whisperGain).connect(send);
  whisperGain.connect(dry);
  whisper.start();

  let chord = 0;
  let chordClock = 0;
  // The music box: a slow phrase of bell notes over the pad, picked from the
  // chord in play. It thins out when shades close in and the lamp runs low.
  let bellClock = 2;
  let phrase = 0;
  const MELODY = [0, 2, 1, 3, 2, 0, 3, 1];

  const tone = (freq: number, at: number, length: number, level: number, type: OscillatorType, toFreq?: number, wetOnly?: boolean) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (toFreq) osc.frequency.exponentialRampToValueAtTime(toFreq, at + length);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(g);
    if (!wetOnly) g.connect(dry);
    g.connect(send);
    osc.start(at);
    osc.stop(at + length + 0.05);
  };
  const burst = (at: number, length: number, level: number, freq: number, q: number, kind: BiquadFilterType) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = kind;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(f).connect(g);
    g.connect(dry);
    g.connect(send);
    src.start(at, Math.random() * 1.5);
    src.stop(at + length + 0.05);
  };

  return {
    update(dt, state) {
      const now = ctx.currentTime;
      chordClock += dt;
      if (chordClock > 9) {
        chordClock = 0;
        chord = (chord + 1) % CHORDS.length;
        for (let i = 0; i < voices.length; i += 1) voices[i].frequency.setTargetAtTime(note(CHORDS[chord][i]), now, 1.4);
      }
      bellClock -= dt;
      if (bellClock <= 0) {
        const calm = Math.max(0, 1 - state.danger * 1.5);
        bellClock = 1.6 + (phrase % 4 === 3 ? 2.4 : 0) + Math.random() * 0.8 + state.danger * 2;
        if (calm > 0.1) {
          const n = CHORDS[chord][MELODY[phrase % MELODY.length]] + 24 + (phrase % 8 > 5 ? 12 : 0);
          const level = (0.018 + state.depth * 0.012) * calm;
          tone(note(n), now + 0.01, 2.6, level, 'sine', undefined, false);
          tone(note(n + 12), now + 0.01, 1.2, level * 0.35, 'sine', undefined, true);
        }
        phrase += 1;
      }
      padFilter.frequency.setTargetAtTime(420 + state.depth * 900 + state.beam * 500, now, 0.5);
      humGain.gain.setTargetAtTime(0.012 + state.beam * 0.05, now, 0.3);
      shimmer.detune.setTargetAtTime(state.low * -60, now, 0.5);
      whisperGain.gain.setTargetAtTime(state.danger * 0.16 + state.low * 0.03, now, 0.25);
      whisperFilter.frequency.setTargetAtTime(700 + state.danger * 900, now, 0.3);
    },
    play(name) {
      const t = ctx.currentTime + 0.005;
      switch (name) {
        case 'turn':
          burst(t, 0.06, 0.25, 2400, 2, 'bandpass');
          tone(320, t, 0.18, 0.08, 'square', 260);
          tone(note(24), t + 0.03, 0.4, 0.04, 'sine');
          break;
        case 'turnBack':
          burst(t, 0.06, 0.25, 2000, 2, 'bandpass');
          tone(260, t, 0.18, 0.08, 'square', 320);
          tone(note(22), t + 0.03, 0.4, 0.04, 'sine');
          break;
        case 'undo':
          tone(note(19), t, 0.25, 0.06, 'triangle', note(7));
          burst(t, 0.2, 0.12, 900, 1, 'bandpass');
          break;
        case 'deny':
          tone(150, t, 0.15, 0.08, 'square', 120);
          break;
        case 'lock':
          [0, 7, 12, 19].forEach((n, i) => tone(note(24 + n), t + i * 0.07, 1.6, 0.07, 'sine'));
          tone(note(12), t, 1.2, 0.05, 'triangle');
          break;
        case 'wrong':
          tone(note(13), t, 0.5, 0.04, 'sine');
          tone(note(14), t, 0.5, 0.04, 'sine');
          break;
        case 'solved':
          [0, 3, 7, 12, 15, 19, 24].forEach((n, i) => tone(note(12 + n), t + i * 0.09, 1.4, 0.06, 'triangle'));
          break;
        case 'gate':
          burst(t, 1.4, 0.35, 140, 0.8, 'lowpass');
          tone(55, t, 1.2, 0.12, 'sawtooth', 45);
          break;
        case 'door':
          burst(t, 0.7, 0.25, 220, 1, 'lowpass');
          tone(70, t, 0.6, 0.08, 'square', 60);
          break;
        case 'eye':
          tone(note(31), t, 0.8, 0.04, 'sine', note(36));
          break;
        case 'hurt':
          tone(note(-5), t, 0.5, 0.18, 'sawtooth', note(-17));
          burst(t, 0.3, 0.3, 500, 1, 'lowpass');
          break;
        case 'dispel':
          burst(t, 0.35, 0.18, 3200, 3, 'bandpass');
          tone(note(28), t, 0.3, 0.04, 'sine', note(40));
          break;
        case 'shade':
          tone(note(-1), t, 1.1, 0.05, 'sine', note(-6), true);
          break;
        case 'step':
          burst(t, 0.05, 0.06, 600 + Math.random() * 300, 1.5, 'bandpass');
          break;
        case 'enter':
          tone(note(12), t, 1.5, 0.05, 'sine');
          tone(note(19), t + 0.15, 1.5, 0.04, 'sine');
          break;
        case 'win':
          [0, 4, 7, 12, 16, 19, 24, 28].forEach((n, i) => tone(note(12 + n), t + i * 0.12, 2.2, 0.06, 'triangle'));
          break;
        case 'flare':
          burst(t, 0.5, 0.32, 1800, 0.7, 'bandpass');
          tone(note(7), t, 0.6, 0.07, 'sawtooth', note(31));
          tone(note(19), t + 0.04, 0.9, 0.05, 'triangle', note(26));
          break;
        case 'eclipse':
          tone(note(5), t, 0.9, 0.09, 'sawtooth', note(-7));
          tone(note(6), t, 0.9, 0.05, 'sine', note(-6), true);
          break;
        case 'ember':
          tone(note(36), t, 0.25, 0.04, 'sine', note(43));
          tone(note(31), t + 0.05, 0.35, 0.03, 'triangle');
          break;
        case 'seal':
          tone(note(19), t, 0.35, 0.03, 'sine', note(24));
          break;
        case 'surge':
          [0, 1, 0, -1].forEach((n, i) => tone(note(-12 + n), t + i * 0.25, 1.2, 0.1, 'sawtooth', note(-17 + n)));
          burst(t, 2, 0.3, 300, 0.7, 'lowpass');
          break;
        case 'scorch':
          burst(t, 0.15, 0.08, 2600, 4, 'bandpass');
          break;
        case 'lose':
          [12, 8, 3, 0, -5].forEach((n, i) => tone(note(n), t + i * 0.22, 1.4, 0.07, 'sine'));
          break;
      }
    },
  };
}
