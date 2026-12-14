// Offline synthesis of loops (build time only). Mono Float32 at 48 kHz.
import { midiHz } from '../src/core/music';
import { rng, type NoteEvent, type Syllable } from '../src/core/patterns';
import { TUNING, beatSec } from '../src/core/tuning';

const SR = TUNING.sampleRate;
const TAU = Math.PI * 2;

/** RBJ biquad. */
class Biquad {
  b0 = 1; b1 = 0; b2 = 0; a1 = 0; a2 = 0; x1 = 0; x2 = 0; y1 = 0; y2 = 0;
  static make(type: 'lp' | 'hp' | 'bp', f: number, q = 0.707): Biquad {
    const w = (TAU * Math.min(f, SR * 0.45)) / SR;
    const cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const bq = new Biquad();
    if (type === 'lp') { bq.b0 = (1 - cos) / 2 / a0; bq.b1 = (1 - cos) / a0; bq.b2 = bq.b0; }
    else if (type === 'hp') { bq.b0 = (1 + cos) / 2 / a0; bq.b1 = -(1 + cos) / a0; bq.b2 = bq.b0; }
    else { bq.b0 = alpha / a0; bq.b1 = 0; bq.b2 = -alpha / a0; }
    bq.a1 = (-2 * cos) / a0; bq.a2 = (1 - alpha) / a0;
    return bq;
  }
  p(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

const noise = (r: () => number) => r() * 2 - 1;
const env = (t: number, a: number, d: number): number => (t < a ? t / a : Math.exp(-(t - a) / d));

/** Per-world sound. The v2 instruments (marimba/kalimba, arp, upright/808, water/synth kits, frog/robot voices) give a world its own colour. */
export interface Timbre {
  melody: 'pluck' | 'bell' | 'flute' | 'marimba' | 'arp';
  voiceBrightness: number;
  bass: 'round' | 'fat' | 'soft' | 'upright' | 'sub808';
  kit: 'lofi' | 'bouncy' | 'soft' | 'electro' | 'glass' | 'water' | 'synth' | 'dream';
  /** The dreamy sound for kids: when set, every layer is rendered by the dream voices below (the field names the world's melody instrument). */
  dream?: 'musicbox' | 'carousel' | 'celesta' | 'flute' | 'pad' | 'xylophone' | 'boing';
  /** The lively children's-show variant of the dream sound: bouncy bass, snappy friendly drums, bright short voices, a small room. */
  lively?: boolean;
  bonus?: 'bell' | 'kalimba' | 'arp';
  voiceStyle?: 'frog' | 'robot';
}

/** Two cascaded one-pole low-passes whose cutoff may change every sample (filter sweeps). */
class SweepLP {
  y1 = 0; y2 = 0;
  p(x: number, fc: number): number { const a = 1 - Math.exp((-TAU * Math.min(fc, SR * 0.45)) / SR); this.y1 += a * (x - this.y1); this.y2 += a * (this.y1 - this.y2); return this.y2; }
}

/** v2 kits: every drum is the world's own (pond: water drops, log drum, rain stick; neon: 808 kick, synth toms, zaps). */
function drumV2(n: NoteEvent, r: () => number, kit: 'water' | 'synth'): Float32Array {
  const len = Math.floor(SR * 0.6);
  const o = new Float32Array(len);
  const v = n.vel;
  const W = kit === 'water';
  switch (n.drum) {
    case 'kick': { // a fundamental plus its 2nd harmonic (a laptop or phone speaker plays the harmonic), a mid thump and a short click
      let ph = 0; const lp = Biquad.make('lp', W ? 1800 : 3500); const ck = Biquad.make('bp', 3200, 1);
      for (let i = 0; i < len; i++) { const t = i / SR; const f = W ? 60 + 80 * Math.exp(-t * 28) : 52 + 140 * Math.exp(-t * 36); ph += (TAU * f) / SR; const body = (Math.sin(ph) + 0.55 * Math.sin(2 * ph) * Math.exp(-t * 14) + 0.3 * Math.sin(3 * ph) * Math.exp(-t * 22)) * Math.exp(-t * (W ? 9 : 5)); const click = t < 0.008 ? ck.p(noise(r)) * (1 - t / 0.008) * 0.5 : 0; o[i] = lp.p((W ? body : Math.tanh(body * 2.2) * 0.8) + click) * 0.8 * v; }
      break;
    }
    case 'snare': { const bp = Biquad.make('bp', W ? 1500 : 2000, W ? 0.5 : 0.9), lp = Biquad.make('lp', W ? 3500 : 7500); for (let i = 0; i < len; i++) { const t = i / SR; const att = W ? Math.min(1, t / 0.02) : 1; o[i] = (lp.p(bp.p(noise(r))) * (W ? 2.4 : 2.6) * att * Math.exp(-t * (W ? 12 : 28)) + Math.sin(TAU * (W ? 175 : 215) * t) * Math.exp(-t * (W ? 20 : 26)) * (W ? 0.55 : 0.65) + Math.sin(TAU * (W ? 290 : 340) * t) * Math.exp(-t * 34) * 0.25) * 0.75 * v; } break; }
    case 'clap': { // pond: a finger snap; neon: a wide clap with a tail
      const bp = Biquad.make('bp', W ? 2300 : 1100, W ? 1.4 : 0.7);
      for (let i = 0; i < len; i++) { const t = i / SR; const burst = W ? Math.exp(-t * 120) : [0, 0.011, 0.022, 0.033].reduce((a, s) => a + (t >= s ? Math.exp(-(t - s) * 110) : 0), 0) * 0.45 + Math.exp(-t * 9) * 0.35; o[i] = bp.p(noise(r)) * burst * (W ? 2.2 : 1.7) * v; }
      break;
    }
    case 'hat': case 'openhat': { const bp = Biquad.make('bp', W ? 5200 : 6800, W ? 1.1 : 0.8), lp = Biquad.make('lp', W ? 6500 : 8000); const d = n.drum === 'hat' ? (W ? 0.025 : 0.02) : (W ? 0.12 : 0.2); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * Math.exp(-t / d) * (W ? 0.6 : 0.85) * v; } break; }
    case 'shaker': { // pond: a soft rain stick; neon: a tight electronic tick
      const bp = Biquad.make('bp', W ? 3000 : 6500, W ? 0.5 : 1.2), lp = Biquad.make('lp', W ? 5500 : 8000);
      for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * (W ? env(t, 0.015, 0.07) * 0.75 : env(t, 0.001, 0.012) * 1.1) * v; }
      break;
    }
    case 'tom': { // pond: a water drop (pitch glides up); neon: a synth tom (pitch drops, a little noise)
      let ph = 0;
      for (let i = 0; i < len; i++) { const t = i / SR; const f = W ? 380 + 900 * (1 - Math.exp(-t * 55)) : 90 + 140 * Math.exp(-t * 22); ph += (TAU * f) / SR; o[i] = (Math.sin(ph) * Math.exp(-t * (W ? 24 : 9)) + (W ? Math.sin(ph * 0.5) * Math.exp(-t * 16) * 0.7 + Math.sin(ph * 1.5) * Math.exp(-t * 40) * 0.2 : noise(r) * Math.exp(-t * 60) * 0.12 + Math.sin(ph * 2) * Math.exp(-t * 25) * 0.25)) * (W ? 0.75 : 0.8) * v; }
      break;
    }
    default: { // 'wood' - pond: a hollow log drum; neon: a laser zap
      let ph = 0;
      for (let i = 0; i < len; i++) { const t = i / SR; const f = W ? 520 : 300 + 1500 * Math.exp(-t * 70); ph += (TAU * f) / SR; o[i] = W ? (Math.sin(ph) * Math.exp(-t * 32) * 0.7 + Math.sin(ph * 2.76) * Math.exp(-t * 60) * 0.2) * v : Math.sin(ph) * Math.exp(-t * 28) * 0.5 * v; }
    }
  }
  return o;
}

type Voice = (n: NoteEvent, bps: number, r: () => number) => { start: number; samples: Float32Array };

function drumVoice(n: NoteEvent, bps: number, r: () => number, kit: Timbre['kit']): Float32Array {
  if (kit === 'water' || kit === 'synth') return drumV2(n, r, kit);
  const len = Math.floor(SR * 0.5);
  const o = new Float32Array(len);
  const v = n.vel;
  // Drum character per world: lofi = round and dusty, bouncy = snappy and bright, soft = brushed and gentle.
  const K = ({ lofi: { kf: 0.85, kd: 8, sf: 0.75, sd: 20, hf: 0.9, hamp: 0.7, lp: 4800 }, bouncy: { kf: 1.2, kd: 11, sf: 1.3, sd: 24, hf: 1.15, hamp: 1.05, lp: 8000 }, soft: { kf: 0.7, kd: 6, sf: 0.65, sd: 12, hf: 0.8, hamp: 0.55, lp: 3600 }, electro: { kf: 1.0, kd: 14, sf: 1.5, sd: 27, hf: 1.3, hamp: 1.15, lp: 8000 }, glass: { kf: 0.9, kd: 10, sf: 1.4, sd: 32, hf: 1.5, hamp: 0.85, lp: 8000 } } as Record<string, { kf: number; kd: number; sf: number; sd: number; hf: number; hamp: number; lp: number }>)[kit]!;
  switch (n.drum) {
    case 'kick': { let ph = 0; for (let i = 0; i < len; i++) { const t = i / SR; const f = (45 + 90 * Math.exp(-t * 28)) * K.kf; ph += (TAU * f) / SR; o[i] = Math.sin(ph) * Math.exp(-t * K.kd) * 0.95 * v; } break; }
    case 'tom': { let ph = 0; for (let i = 0; i < len; i++) { const t = i / SR; const f = 110 + 90 * Math.exp(-t * 18); ph += (TAU * f) / SR; o[i] = Math.sin(ph) * Math.exp(-t * 11) * 0.8 * v; } break; }
    case 'snare': { const bp = Biquad.make('bp', 1900 * K.sf, 0.8), lp = Biquad.make('lp', Math.min(6500, K.lp + 1500)); for (let i = 0; i < len; i++) { const t = i / SR; const att = kit === 'soft' ? Math.min(1, t / 0.012) : 1; o[i] = (lp.p(bp.p(noise(r))) * 2.4 * att * Math.exp(-t * K.sd) + Math.sin(TAU * 190 * t) * Math.exp(-t * 28) * (kit === 'soft' ? 0.2 : 0.5)) * 0.7 * v; } break; }
    case 'clap': { const bp = Biquad.make('bp', 1300, 0.9); for (let i = 0; i < len; i++) { const t = i / SR; const burst = [0, 0.012, 0.024].reduce((a, s) => a + (t >= s ? Math.exp(-(t - s) * 90) : 0), 0) * 0.5 + Math.exp(-t * 18) * 0.6; o[i] = bp.p(noise(r)) * burst * 1.6 * v; } break; }
    case 'hat': case 'openhat': { const bp = Biquad.make('bp', 6000 * K.hf, 0.7), lp = Biquad.make('lp', Math.min(8000, K.lp + 1500)); const d = n.drum === 'hat' ? 0.03 : 0.16; for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * Math.exp(-t / d) * 0.9 * K.hamp * v; } break; }
    case 'shaker': { const bp = Biquad.make('bp', 4200, 0.6), lp = Biquad.make('lp', 7500); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * env(t, 0.008, 0.04) * 0.9 * v; } break; }
    default: { for (let i = 0; i < len; i++) { const t = i / SR; o[i] = Math.sin(TAU * 820 * t) * Math.exp(-t * 55) * 0.6 * v + Math.sin(TAU * 1230 * t) * Math.exp(-t * 70) * 0.25 * v; } }
  }
  void bps;
  return o;
}

/** pond: a plucked upright bass (thumb thump, falling into the note); neon: an 808 sub with a pitch drop and warm drive. */
function bassV2(kind: 'upright' | 'sub808'): Voice {
  return (n, bps) => {
    const dur = n.dur / bps;
    const U = kind === 'upright';
    const len = Math.floor(SR * (dur + (U ? 0.3 : 0.2)));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const lp = Biquad.make('lp', U ? 1500 : 2400, 0.8); // the harmonics up to ~2 kHz are what a phone speaker can actually play (it cannot reproduce the fundamental)
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      ph += (TAU * f * (U ? 1 + 0.03 * Math.exp(-t * 45) : 1 + 0.5 * Math.exp(-t * 32))) / SR;
      const rel = t < dur ? 1 : Math.exp(-(t - dur) / (U ? 0.08 : 0.05));
      const e = Math.min(1, t / (U ? 0.004 : 0.003)) * rel * (U ? 0.35 + 0.65 * Math.exp(-t * 4.5) : 0.75 + 0.25 * Math.exp(-t * 6));
      const raw = U ? Math.sin(ph) * 0.7 + Math.sin(2 * ph) * 0.5 * Math.exp(-t * 2.5) + Math.sin(3 * ph) * 0.38 * Math.exp(-t * 4) + Math.sin(4 * ph) * 0.22 * Math.exp(-t * 7) + Math.sin(5 * ph) * 0.1 * Math.exp(-t * 10) : Math.tanh(Math.sin(ph) * 4 + Math.sin(2 * ph) * 0.8) * 0.75;
      o[i] = lp.p(raw) * e * 0.9 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

function bassVoice(kind: Timbre['bass']): Voice {
  if (kind === 'upright' || kind === 'sub808') return bassV2(kind);
  return (n, bps) => {
    const dur = n.dur / bps;
    const len = Math.floor(SR * (dur + 0.25));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const lp = Biquad.make('lp', kind === 'fat' ? 700 : kind === 'round' ? 420 : 260, 0.9);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      ph += (TAU * f) / SR;
      const e = Math.min(1, t / 0.006) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.06)) * (kind === 'soft' ? 1 : 0.5 + 0.5 * Math.exp(-t * 3));
      const saw = 2 * ((ph / TAU) % 1) - 1;
      const raw = Math.sin(ph) * 0.8 + Math.sin(2 * ph) * 0.18 + (kind === 'fat' ? saw * 0.35 : 0);
      o[i] = lp.p(raw) * e * 0.9 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

/** pond: wooden marimba (and a kalimba for secrets); neon: a detuned synth arp with a filter that closes on every note. */
function melodyV2(kind: 'marimba' | 'kalimba' | 'arp', bright = 1): Voice {
  return (n, bps, r) => {
    const dur = n.dur / bps;
    const len = Math.floor(SR * (dur + (kind === 'arp' ? 0.25 : 0.9)));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const click = Biquad.make('bp', 2600, 1.2);
    const sweep = new SweepLP();
    const lp = Biquad.make('lp', kind === 'arp' ? 3600 : 5200, 0.6); // the arp stays under the 2.6-3.8 kHz ceiling set when the melodies were softened
    let p1 = 0, p2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      let s: number;
      if (kind === 'marimba') {
        s = Math.sin(TAU * f * t) * Math.exp(-t * 6.5) + 0.3 * Math.sin(TAU * f * 4 * t) * Math.exp(-t * 30) + (t < 0.006 ? click.p(noise(r)) * 0.25 * (1 - t / 0.006) : 0);
      } else if (kind === 'kalimba') {
        s = Math.sin(TAU * f * t) * Math.exp(-t * 3.2) + 0.18 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 40) + 0.08 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 8);
      } else {
        p1 += (TAU * f * 1.0035) / SR; p2 += (TAU * f * 0.9965) / SR;
        let sq = 0;
        for (let h = 1; h <= 9; h += 2) if (f * h < 7000) sq += (Math.sin(h * p1) + Math.sin(h * p2)) / h;
        const g = (t < dur ? 1 : Math.exp(-(t - dur) / 0.07)) * (0.55 + 0.45 * Math.exp(-t * 7));
        s = sweep.p(sq * 0.5, 600 + 2300 * bright * Math.exp(-t * 9)) * 1.6 * g;
      }
      o[i] = lp.p(s * Math.min(1, t / 0.003)) * 0.6 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

function melodyVoice(kind: Timbre['melody'] | 'kalimba'): Voice {
  if (kind === 'marimba' || kind === 'arp' || kind === 'kalimba') return melodyV2(kind);
  return (n, bps) => {
    const dur = n.dur / bps;
    const tail = kind === 'bell' ? 1.0 : 0.5;
    const len = Math.floor(SR * (dur + tail));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    // Warm, rounded tones: harmonic FM (no metallic inharmonic partials), soft attack, and a low-pass that removes the shrill top end.
    const lp = Biquad.make('lp', kind === 'flute' ? 3300 : kind === 'bell' ? 2800 : 2600, 0.6);
    const lp2 = Biquad.make('lp', 3800, 0.5);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      let s: number;
      if (kind === 'bell') {
        const mod = Math.sin(TAU * f * 2 * t) * 0.7 * Math.exp(-t * 9);
        s = Math.sin(TAU * f * t + mod) * Math.exp(-t * 2.8) + 0.18 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 6);
      } else if (kind === 'pluck') {
        s = Math.sin(TAU * f * t) * Math.exp(-t * 5.5) + 0.22 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 11);
      } else {
        const vib = Math.sin(TAU * 5 * t) * 0.003 * Math.min(1, t / 0.3);
        s = (Math.sin(TAU * f * t * (1 + vib)) + 0.07 * Math.sin(TAU * f * 2 * t)) * Math.min(1, t / 0.05) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.14));
      }
      o[i] = lp2.p(lp.p(s * Math.min(1, t / 0.006))) * 0.6 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

const FORMANTS: Record<Syllable, { v: [number, number, number][]; onset: 'b' | 'd' | 'l' | 'h' }> = {
  doo: { v: [[330, 70, 1], [800, 90, 0.35], [2500, 140, 0.1]], onset: 'd' }, // "oo"
  bah: { v: [[730, 90, 1], [1090, 110, 0.5], [2440, 160, 0.15]], onset: 'b' }, // "ah"
  la: { v: [[700, 90, 1], [1220, 110, 0.5], [2600, 160, 0.15]], onset: 'l' },
  hey: { v: [[530, 80, 1], [1840, 120, 0.5], [2480, 160, 0.15]], onset: 'h' }, // "eh"
};

function voiceVoice(brightness: number, style?: Timbre['voiceStyle']): Voice {
  return (n, bps, r) => {
    const dur = n.dur / bps;
    const len = Math.floor(SR * (dur + 0.12));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const fm = FORMANTS[n.syl!];
    // frog: formants a little lower (a rounder, bigger mouth); robot: odd harmonics only, no vibrato, a 32 Hz ring wobble.
    const fShift = style === 'frog' ? 0.88 : 1;
    const filters = fm.v.map(([fc, bw, g]) => ({ bq: Biquad.make('bp', fc * fShift, (fc * fShift) / bw), g }));
    const croak = Biquad.make('bp', 700, 1.5);
    const lp = Biquad.make('lp', 3200 + brightness * 2500);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const vib = style === 'robot' ? 1 : style === 'frog' ? (1 - 0.06 * Math.exp(-t * 18)) * (1 + Math.sin(TAU * 4 * t) * 0.012 * Math.min(1, t / 0.15)) : 1 + Math.sin(TAU * 5.5 * t) * 0.006 * Math.min(1, t / 0.2);
      ph += (TAU * f * vib) / SR;
      // glottal-ish source: band-limited saw (first 14 harmonics, rolled off)
      let src = 0;
      for (let h = 1; h <= 14; h++) if (f * h < 7000 && !(style === 'robot' && h % 2 === 0)) src += Math.sin(h * ph) / h;
      let y = 0;
      for (const fl of filters) y += fl.bq.p(src) * fl.g;
      const amp = Math.min(1, t / 0.025) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.04));
      // consonant burst at the start
      let cons = t < 0.05 ? noise(r) * Math.exp(-t * (fm.onset === 'h' ? 40 : 90)) * (fm.onset === 'h' ? 0.12 : 0.18) : 0;
      if (style === 'frog' && t < 0.09) cons += croak.p(noise(r)) * (0.5 + 0.5 * Math.sin(TAU * 28 * t)) * Math.exp(-t * 30) * 0.5; // a little "rrr" at the start
      const ring = style === 'robot' ? 0.6 + 0.4 * Math.sin(TAU * 32 * t) : 1;
      o[i] = lp.p(y * 2.2 * amp * ring + cons) * n.vel * 0.45;
    }
    return { start: 0, samples: o };
  };
}

/** The dreamy kids sound: soft attacks, round tones, a long gentle reverb, brush-like drums. Each world keeps its own melody instrument. */
function dreamMelody(kind: NonNullable<Timbre['dream']>): Voice {
  return (n, bps, r) => {
    const dur = n.dur / bps;
    const long = kind === 'flute' || kind === 'pad';
    const short = kind === 'xylophone' || kind === 'boing';
    const len = Math.floor(SR * (dur + (short ? 0.5 : long ? 0.5 : 2.2)));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const lp = Biquad.make('lp', kind === 'celesta' ? 3400 : kind === 'pad' ? 2400 : kind === 'xylophone' ? 3800 : kind === 'boing' ? 2800 : 3000, 0.6);
    const breath = Biquad.make('bp', 2500, 0.8);
    const sweep = new SweepLP();
    let p1 = 0, p2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      let s: number;
      if (kind === 'musicbox') {
        s = (Math.sin(TAU * f * t) + Math.sin(TAU * f * 1.003 * t)) * 0.5 * Math.exp(-t * 3) + 0.28 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 7) + 0.1 * Math.sin(TAU * f * 3.01 * t) * Math.exp(-t * 12);
        s *= Math.min(1, t / 0.007);
      } else if (kind === 'carousel') {
        s = (Math.sin(TAU * f * t) + Math.sin(TAU * f * 1.004 * t)) * 0.5 * Math.exp(-t * 2.4) + 0.3 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 4) + 0.12 * Math.sin(TAU * f * 4 * t) * Math.exp(-t * 9);
        s *= Math.min(1, t / 0.009);
      } else if (kind === 'celesta') {
        s = Math.sin(TAU * f * t) * Math.exp(-t * 2.6) + 0.35 * Math.sin(TAU * f * 4 * t) * Math.exp(-t * 13) + 0.12 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 6);
        s *= Math.min(1, t / 0.006);
      } else if (kind === 'xylophone') {
        s = (Math.sin(TAU * f * t) * Math.exp(-t * 9) + 0.45 * Math.sin(TAU * f * 3 * t) * Math.exp(-t * 26) + 0.18 * Math.sin(TAU * f * 6 * t) * Math.exp(-t * 45)) * Math.min(1, t / 0.002);
      } else if (kind === 'boing') {
        const g = f * (1 + 0.04 * Math.exp(-t * 55));
        p1 += (TAU * g) / SR;
        s = (Math.sin(p1) + 0.3 * Math.sin(3 * p1) + 0.12 * Math.sin(5 * p1)) * Math.min(1, t / 0.003) * (t < dur ? Math.exp(-t * 6) : Math.exp(-t * 6) * Math.exp(-(t - dur) / 0.05));
      } else if (kind === 'flute') {
        const vib = 1 + Math.sin(TAU * 4.8 * t) * 0.004 * Math.min(1, t / 0.4);
        s = (Math.sin(TAU * f * t * vib) + 0.06 * Math.sin(TAU * f * 2 * t)) * Math.min(1, t / 0.07) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.2)) + breath.p(noise(r)) * 0.025 * Math.min(1, t / 0.07) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.2));
      } else {
        p1 += (TAU * f * 1.004) / SR; p2 += (TAU * f * 0.996) / SR;
        let sq = 0;
        for (let h = 1; h <= 7; h += 2) if (f * h < 6000) sq += (Math.sin(h * p1) + Math.sin(h * p2)) / h;
        s = sweep.p(sq * 0.5, 900 + 900 * Math.exp(-t * 4)) * 1.4 * Math.min(1, t / 0.03) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.3)) * (0.7 + 0.3 * Math.exp(-t * 3));
      }
      o[i] = lp.p(s) * 0.6 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

/** A small choir: three slightly detuned voices, a slow swell, gentle vibrato and a breath of air. */
function dreamVoice(brightness: number, lively = false): Voice {
  return (n, bps, r) => {
    const dur = n.dur / bps;
    const len = Math.floor(SR * (dur + 0.35));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const fm = FORMANTS[n.syl!];
    const filters = fm.v.map(([fc, bw, g]) => ({ bq: Biquad.make('bp', fc, fc / bw), g }));
    const air = Biquad.make('bp', 2200, 0.7);
    const lp = Biquad.make('lp', (lively ? 3000 : 2300) + brightness * 900);
    const ph = [0, 0.4, 0.8];
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const vib = 1 + Math.sin(TAU * 4.8 * t) * (lively ? 0.002 : 0.004) * Math.min(1, t / 0.25);
      let src = 0;
      [1, 1.006, 0.994].forEach((d, k) => { ph[k]! += (TAU * f * d * vib) / SR; for (let h = 1; h <= 9; h++) if (f * h < 6000) src += Math.sin(h * ph[k]!) / h; });
      let y = 0;
      for (const fl of filters) y += fl.bq.p(src) * fl.g;
      const amp = Math.min(1, t / (lively ? 0.025 : 0.08)) * (t < dur ? 1 : Math.exp(-(t - dur) / (lively ? 0.08 : 0.2)));
      o[i] = lp.p(y * 0.8 * amp + air.p(noise(r)) * (lively ? 0.012 : 0.03) * amp) * n.vel * 0.45;
    }
    return { start: 0, samples: o };
  };
}

/** A round, warm bass: slow attack, harmonics up to ~1.4 kHz so a small speaker can still play it. */
function dreamBass(): Voice {
  return (n, bps) => {
    const dur = n.dur / bps;
    const len = Math.floor(SR * (dur + 0.3));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const lp = Biquad.make('lp', 1400, 0.7);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      ph += (TAU * f) / SR;
      const e = Math.min(1, t / 0.014) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.12)) * (0.6 + 0.4 * Math.exp(-t * 2.5));
      const raw = Math.sin(ph) + 0.5 * Math.sin(2 * ph) * Math.exp(-t * 1.5) + 0.3 * Math.sin(3 * ph) * Math.exp(-t * 2.5) + 0.12 * Math.sin(4 * ph) * Math.exp(-t * 4);
      o[i] = lp.p(raw) * e * 0.8 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

/** A bouncy, plucky bass for the children's-show worlds: short, round, with harmonics a small speaker can play. */
function livelyBass(): Voice {
  return (n, bps) => {
    const dur = n.dur / bps;
    const len = Math.floor(SR * (Math.min(dur, 0.6) + 0.2));
    const o = new Float32Array(len);
    const f = midiHz(n.midi!);
    const lp = Biquad.make('lp', 1700, 0.8);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      ph += (TAU * f * (1 + 0.015 * Math.exp(-t * 40))) / SR;
      const e = Math.min(1, t / 0.004) * Math.exp(-t * 4.5) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.05));
      o[i] = lp.p(Math.sin(ph) + 0.6 * Math.sin(2 * ph) * Math.exp(-t * 6) + 0.3 * Math.sin(3 * ph) * Math.exp(-t * 9) + 0.12 * Math.sin(4 * ph) * Math.exp(-t * 12)) * e * 0.85 * n.vel;
    }
    return { start: 0, samples: o };
  };
}

/** Snappy, friendly drums for the children's-show worlds: a kick with a little click, a clap, a woodblock, a tambourine shaker. */
function drumLively(n: NoteEvent, r: () => number): Float32Array {
  const len = Math.floor(SR * 0.6);
  const o = new Float32Array(len);
  const v = n.vel;
  switch (n.drum) {
    case 'kick': { let ph = 0; const lp = Biquad.make('lp', 2800); const ck = Biquad.make('bp', 2800, 1); for (let i = 0; i < len; i++) { const t = i / SR; ph += (TAU * (55 + 95 * Math.exp(-t * 35))) / SR; o[i] = lp.p((Math.sin(ph) + 0.5 * Math.sin(2 * ph) * Math.exp(-t * 14)) * Math.exp(-t * 9) + (t < 0.006 ? ck.p(noise(r)) * (1 - t / 0.006) * 0.25 : 0)) * 0.85 * v; } break; }
    case 'snare': { const bp = Biquad.make('bp', 2200, 0.7), lp = Biquad.make('lp', 6500); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = (lp.p(bp.p(noise(r))) * env(t, 0.002, 0.07) * 2 + Math.sin(TAU * 210 * t) * Math.exp(-t * 22) * 0.4) * 0.7 * v; } break; }
    case 'clap': { const bp = Biquad.make('bp', 1500, 0.8); for (let i = 0; i < len; i++) { const t = i / SR; const burst = [0, 0.011, 0.022].reduce((a, s) => a + (t >= s ? Math.exp(-(t - s) * 120) : 0), 0) * 0.4 + Math.exp(-t * 18) * 0.5; o[i] = bp.p(noise(r)) * burst * 1.5 * v; } break; }
    case 'hat': case 'openhat': { const bp = Biquad.make('bp', 6500, 0.8), lp = Biquad.make('lp', 7500); const d = n.drum === 'hat' ? 0.025 : 0.12; for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * env(t, 0.002, d) * 0.55 * v; } break; }
    case 'shaker': { const bp = Biquad.make('bp', 5200, 0.6), lp = Biquad.make('lp', 7500); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * (env(t, 0.002, 0.05) + 0.5 * env(Math.max(0, t - 0.03), 0.002, 0.04)) * 0.7 * v; } break; }
    case 'tom': { let ph = 0; const lp = Biquad.make('lp', 1600); for (let i = 0; i < len; i++) { const t = i / SR; ph += (TAU * (130 + 80 * Math.exp(-t * 25))) / SR; o[i] = lp.p(Math.sin(ph) * Math.exp(-t * 11) + 0.3 * Math.sin(2 * ph) * Math.exp(-t * 18)) * 0.9 * v; } break; }
    default: { for (let i = 0; i < len; i++) { const t = i / SR; o[i] = (Math.sin(TAU * 900 * t) * Math.exp(-t * 50) * 0.7 + Math.sin(TAU * 1400 * t) * Math.exp(-t * 70) * 0.2) * v; } }
  }
  return o;
}

/** Brush-like drums: a heartbeat kick, a swishing snare, a soft shaker and round toms. */
function drumDream(n: NoteEvent, r: () => number): Float32Array {
  const len = Math.floor(SR * 0.7);
  const o = new Float32Array(len);
  const v = n.vel;
  switch (n.drum) {
    case 'kick': { let ph = 0; const lp = Biquad.make('lp', 1500); for (let i = 0; i < len; i++) { const t = i / SR; ph += (TAU * (58 + 60 * Math.exp(-t * 30))) / SR; o[i] = lp.p((Math.sin(ph) + 0.5 * Math.sin(2 * ph) * Math.exp(-t * 12) + 0.25 * Math.sin(3 * ph) * Math.exp(-t * 20)) * Math.exp(-t * 8) * Math.min(1, t / 0.004)) * 0.85 * v; } break; }
    case 'snare': { const bp = Biquad.make('bp', 3200, 0.5), lp = Biquad.make('lp', 6000); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = (lp.p(bp.p(noise(r))) * env(t, 0.012, 0.09) * 1.6 + Math.sin(TAU * 190 * t) * Math.exp(-t * 22) * 0.25) * 0.8 * v; } break; }
    case 'clap': { const bp = Biquad.make('bp', 2000, 1); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = bp.p(noise(r)) * Math.exp(-t * 60) * Math.min(1, t / 0.003) * 1.2 * v; } break; }
    case 'hat': case 'openhat': { const bp = Biquad.make('bp', 5500, 0.8), lp = Biquad.make('lp', 6500); const d = n.drum === 'hat' ? 0.03 : 0.14; for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * env(t, 0.004, d) * 0.5 * v; } break; }
    case 'shaker': { const bp = Biquad.make('bp', 3500, 0.5), lp = Biquad.make('lp', 5500); for (let i = 0; i < len; i++) { const t = i / SR; o[i] = lp.p(bp.p(noise(r))) * env(t, 0.012, 0.06) * 0.8 * v; } break; }
    case 'tom': { let ph = 0; const lp = Biquad.make('lp', 1200); for (let i = 0; i < len; i++) { const t = i / SR; ph += (TAU * (150 + 60 * Math.exp(-t * 20))) / SR; o[i] = lp.p(Math.sin(ph) * Math.exp(-t * 9) + 0.35 * Math.sin(2 * ph) * Math.exp(-t * 16)) * 0.85 * v; } break; }
    default: { for (let i = 0; i < len; i++) { const t = i / SR; o[i] = (Math.sin(TAU * 700 * t) * Math.exp(-t * 38) * 0.6 + Math.sin(TAU * 1820 * t) * Math.exp(-t * 70) * 0.15) * Math.min(1, t / 0.002) * v; } }
  }
  return o;
}

/** A long soft room: four damped combs and two all-passes, mixed in under the dry sound. */
function reverb(buf: Float32Array, wet: number): void {
  const dry = buf.slice();
  const n = dry.length;
  const acc = new Float32Array(n);
  for (const [t, g] of [[0.067, 0.84], [0.083, 0.83], [0.097, 0.82], [0.113, 0.81]] as const) {
    const d = Math.round(t * SR);
    const y = new Float32Array(n);
    let damp = 0;
    for (let i = 0; i < n; i++) { damp += 0.4 * ((i >= d ? y[i - d]! : 0) - damp); y[i] = dry[i]! + g * damp; acc[i]! += y[i]!; }
  }
  let a = acc;
  for (const [t, g] of [[0.0051, 0.7], [0.0127, 0.7]] as const) {
    const d = Math.round(t * SR);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) y[i] = -g * a[i]! + (i >= d ? a[i - d]! : 0) + g * (i >= d ? y[i - d]! : 0);
    a = y;
  }
  for (let i = 0; i < n; i++) buf[i] = dry[i]! + wet * 0.25 * a[i]!;
}

export type LoopKind = 'drums' | 'bass' | 'melody' | 'voice' | 'bonus';

/** Renders a seamless 4-bar loop: events are rendered twice (the loop repeated) and the second pass is kept. */
export function renderLoop(events: NoteEvent[], kind: LoopKind, bpm: number, timbre: Timbre, seed: number): Float32Array {
  const bps = 1 / beatSec(bpm);
  const loopLen = Math.round(beatSec(bpm) * TUNING.beatsPerBar * TUNING.loopBars * SR);
  const buf = new Float32Array(loopLen * 3);
  const r = rng(seed);
  const kit = timbre.kit;
  const dream = timbre.dream;
  const lively = !!timbre.lively;
  const voice: Voice | null = dream ? (kind === 'bass' ? (lively ? livelyBass() : dreamBass()) : kind === 'melody' || kind === 'bonus' ? dreamMelody(dream) : kind === 'voice' ? dreamVoice(timbre.voiceBrightness, lively) : null) : kind === 'bass' ? bassVoice(timbre.bass) : kind === 'melody' ? melodyVoice(timbre.melody) : kind === 'bonus' ? (timbre.bonus === 'arp' ? melodyV2('arp', 1.4) : melodyVoice(timbre.bonus ?? 'bell')) : kind === 'voice' ? voiceVoice(timbre.voiceBrightness, timbre.voiceStyle) : null;
  for (let pass = 0; pass < 2; pass++) {
    for (const n of events) {
      const startSample = Math.round((n.beat / bps) * SR) + pass * loopLen;
      const samples = voice ? voice(n, bps, r).samples : dream ? (lively ? drumLively(n, r) : drumDream(n, r)) : drumVoice(n, bps, r, kit);
      for (let i = 0; i < samples.length && startSample + i < buf.length; i++) buf[startSample + i]! += samples[i]!;
    }
  }
  if (dream) { reverb(buf, lively ? (kind === 'drums' ? 0.1 : kind === 'bass' ? 0.05 : 0.22) : kind === 'drums' ? 0.25 : kind === 'bass' ? 0.1 : kind === 'voice' ? 0.55 : 0.45); return buf.slice(loopLen, loopLen * 2); }
  // Light room: three decaying echoes mixed in (feeds back from earlier passes thanks to the wrap).
  const wet = kind === 'drums' ? (kit === 'water' || kit === 'synth' ? 0.15 : 0.08) : 0.2;
  const taps: [number, number][] = [[0.173, 0.5], [0.289, 0.35], [0.421, 0.25]];
  const dry = buf.slice();
  const lpWet = Biquad.make('lp', 4500);
  for (const [s, g] of taps) {
    const d = Math.round(s * SR);
    for (let i = d; i < buf.length; i++) buf[i]! += lpWet.p(dry[i - d]!) * g * wet;
  }
  return buf.slice(loopLen, loopLen * 2);
}
