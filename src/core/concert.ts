/**
 * "Concert": the pure rules of one act (option A of the gameplay plan). No UI, no audio, no clock: the caller reports each bar boundary.
 *
 * One song plays without stopping. Every few bars the stage OPENS A REQUEST that the child answers with the normal gestures (drop a singer, mute one):
 *   - enter(layer): "we need <layer> now"  -> hit if that layer is audible at the deadline bar (it was silent when the request opened);
 *   - rest(layer):  "<layer> rests"        -> hit if that layer is silent at the deadline bar (it was audible when the request opened);
 *   - full:         the climax             -> hit if all four layers are audible at the deadline bar.
 * A request is always opened so that the stage does NOT already satisfy it: there are no free hits.
 * The crowd's energy (0..100) rises on a hit (more with a streak), falls on a miss and drains while the stage is silent.
 * Energy 0 = the crowd leaves (lost, retry the act); reaching the last bar with energy > 0 = won, 1-3 stars by the final energy.
 * Pressure escalates in phases: shorter answer windows, closer requests, overlapping requests, a closing `full`.
 * Deterministic: the same seed and the same answers give the same act (so it can be tested with bots).
 */
import { audibleIds, type StageState } from './stageState';
import { LAYERS, type Layer, type Stage } from './types';

export type RequestKind = 'enter' | 'rest' | 'full';
export interface Request { id: number; kind: RequestKind; layer?: Layer; openBar: number; deadlineBar: number }
export interface Phase { fromBar: number; window: number; period: number } // answer window and gap between requests, in bars
export interface ActSpec {
  bars: number; // length of the act in bars
  phases: readonly Phase[]; // sorted by fromBar; the last request of the act is the closing `full`
  startEnergy: number;
  hitGain: number; // energy for a hit
  streakGain: number; // extra per hit already in the streak, capped at streakCap hits
  streakCap: number;
  missLoss: number;
  silentDrain: number; // lost per bar while no singer is audible
  stars: readonly [number, number]; // final energy needed for 2 and 3 stars
}

/** Pond act: 32 bars of a 92 BPM song is about 83 seconds; windows 3 -> 2 -> 2 bars (the last phase has a request every bar, so they overlap). */
export const POND_ACT: ActSpec = {
  bars: 32,
  phases: [{ fromBar: 2, window: 3, period: 3 }, { fromBar: 12, window: 2, period: 2 }, { fromBar: 22, window: 2, period: 1 }],
  startEnergy: 50, hitGain: 7, streakGain: 1, streakCap: 4, missLoss: 18, silentDrain: 6, stars: [55, 80],
};

export type RunStatus = 'playing' | 'won' | 'lost';
export interface Resolved { id: number; kind: RequestKind; layer?: Layer; hit: boolean; bar: number }
export interface RunState {
  spec: ActSpec;
  rng: number; // mulberry32 state
  bar: number; // the last bar boundary reported
  energy: number;
  streak: number;
  misses: number;
  nextId: number;
  open: Request[];
  resolved: Resolved[];
  status: RunStatus;
  stars: 0 | 1 | 2 | 3;
}

const rnd = (s: RunState): number => {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function startRun(spec: ActSpec = POND_ACT, seed = 1): RunState {
  return { spec, rng: seed >>> 0, bar: -1, energy: spec.startEnergy, streak: 0, misses: 0, nextId: 1, open: [], resolved: [], status: 'playing', stars: 0 };
}

/** The layers that can be heard right now (muted, solo-ed away and silent-volume singers do not count). */
export function audibleLayers(stage: Stage, state: StageState): Set<Layer> {
  const out = new Set<Layer>();
  for (const id of audibleIds(state)) { const c = stage.creatures.find((x) => x.id === id); if (c) out.add(c.layer); }
  return out;
}

const phaseAt = (spec: ActSpec, bar: number): Phase | null => {
  let p: Phase | null = null;
  for (const ph of spec.phases) if (bar >= ph.fromBar) p = ph;
  return p;
};
const isMet = (r: Request, heard: ReadonlySet<Layer>): boolean => (r.kind === 'full' ? LAYERS.every((l) => heard.has(l)) : r.kind === 'enter' ? heard.has(r.layer!) : !heard.has(r.layer!));

function openRequest(run: RunState, bar: number, heard: ReadonlySet<Layer>, window: number, closing: boolean): void {
  const busy = new Set(run.open.filter((r) => r.layer).map((r) => r.layer!)); // one request per layer at a time
  let req: Request | null = null;
  if (closing) {
    if (LAYERS.some((l) => !heard.has(l))) req = { id: run.nextId, kind: 'full', openBar: bar, deadlineBar: bar + window };
  } else {
    const silent = LAYERS.filter((l) => !heard.has(l) && !busy.has(l));
    const loud = LAYERS.filter((l) => heard.has(l) && !busy.has(l));
    // mostly ask for what is missing (building the song); once three layers play, rests become likely (the song breathes)
    const restChance = heard.size >= 3 ? 0.45 : heard.size === 2 ? 0.2 : 0;
    const pool = loud.length > 0 && (silent.length === 0 || rnd(run) < restChance) ? loud : silent;
    const kind: RequestKind = pool === loud ? 'rest' : 'enter';
    if (pool.length > 0) req = { id: run.nextId, kind, layer: pool[Math.floor(rnd(run) * pool.length)]!, openBar: bar, deadlineBar: bar + window };
  }
  if (req) { run.nextId++; run.open.push(req); }
}

/**
 * Report that bar boundary `bar` was reached (call once per bar, bar = 0, 1, 2, ...; the layers are those audible at that moment).
 * Resolves the requests whose deadline is this bar, drains energy on a silent stage, opens the next request, and ends the act when due.
 */
export function onBar(run: RunState, bar: number, heard: ReadonlySet<Layer>): RunState {
  if (run.status !== 'playing' || bar <= run.bar) return run;
  const spec = run.spec;
  const next: RunState = { ...run, open: [...run.open], resolved: [...run.resolved] };
  next.bar = bar;
  for (const r of run.open.filter((x) => x.deadlineBar <= bar)) {
    const hit = isMet(r, heard);
    next.open = next.open.filter((x) => x.id !== r.id);
    next.resolved.push({ id: r.id, kind: r.kind, layer: r.layer, hit, bar });
    if (hit) { next.energy = Math.min(100, next.energy + spec.hitGain + spec.streakGain * Math.min(next.streak, spec.streakCap)); next.streak++; }
    else { next.energy -= spec.missLoss; next.streak = 0; next.misses++; }
  }
  if (heard.size === 0 && bar > spec.phases[0]!.fromBar) next.energy -= spec.silentDrain; // the intro bars are free: the crowd waits for the first request
  if (next.energy <= 0) { next.energy = 0; next.status = 'lost'; return next; }
  if (bar >= spec.bars) { // the act is over: unanswered requests do not count against the child
    next.open = [];
    next.status = 'won';
    next.stars = next.energy >= spec.stars[1] ? 3 : next.energy >= spec.stars[0] ? 2 : 1;
    return next;
  }
  const ph = phaseAt(spec, bar);
  if (ph) {
    const closingBar = spec.bars - ph.window; // the last request is the climax
    if (bar === closingBar) openRequest(next, bar, heard, ph.window, true);
    else if (bar < closingBar && (bar - ph.fromBar) % ph.period === 0) openRequest(next, bar, heard, ph.window, false);
  }
  return next;
}
