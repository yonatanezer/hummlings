import { describe, expect, it } from 'vitest';
import { audibleLayers, onBar, POND_ACT, startRun, type RunState } from '../src/core/concert';
import { emptyStage, reduceStage as r } from '../src/core/stageState';
import { LAYERS, type Layer } from '../src/core/types';
import { buildStage } from '../scripts/build-content';

const stage = buildStage(0);
type Bot = (run: RunState, bar: number, heard: Set<Layer>) => Set<Layer>;
/** Plays a whole act: the bot sees the open requests at each bar boundary and returns the layers it makes audible for that boundary. */
function play(bot: Bot, seed = 1, spec = POND_ACT): RunState {
  let run = startRun(spec, seed);
  let heard = new Set<Layer>();
  for (let bar = 0; bar <= spec.bars + 1 && run.status === 'playing'; bar++) {
    heard = bot(run, bar, heard);
    run = onBar(run, bar, heard);
  }
  return run;
}
/** Answers every request in time: at each bar boundary it sets the stage as the requests that fall due now ask (a child who listens). */
const perfect: Bot = (run, bar, heard) => {
  const h = new Set(heard);
  for (const q of run.open.filter((x) => x.deadlineBar <= bar)) { if (q.kind === 'enter') h.add(q.layer!); else if (q.kind === 'rest') h.delete(q.layer!); else LAYERS.forEach((l) => h.add(l)); }
  return h;
};
const idle: Bot = () => new Set();
const answers = (p: number, seed = 99): Bot => { let x = seed; const rand = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; return (run, bar, heard) => (rand() < p ? perfect(run, bar, heard) : heard); };

describe('concert act (pure rules)', () => {
  it('is deterministic for a seed', () => {
    const a = play(perfect, 7), b = play(perfect, 7);
    expect(a.resolved).toEqual(b.resolved);
    expect(play(perfect, 8).resolved).not.toEqual(a.resolved);
  });
  it('a perfect listener wins with three stars and never misses', () => {
    for (let seed = 1; seed <= 20; seed++) { const run = play(perfect, seed); expect(run.status).toBe('won'); expect(run.stars).toBe(3); expect(run.misses).toBe(0); }
  });
  it('an idle child loses: the crowd leaves on a silent stage, early in the act', () => {
    const run = play(idle);
    expect(run.status).toBe('lost');
    expect(run.bar).toBeLessThan(POND_ACT.bars / 2);
  });
  it('a child who only stacks layers and never mutes does not get three stars', () => {
    const stacker: Bot = (run, _b, heard) => { const h = new Set(heard); for (const q of run.open) { if (q.kind === 'enter') h.add(q.layer!); else if (q.kind === 'full') LAYERS.forEach((l) => h.add(l)); } return h; };
    for (const s of [1, 2, 3, 4, 5, 6]) { const run = play(stacker, s); expect(run.status === 'lost' || run.stars < 3).toBe(true); }
  });
  it('shows a gradient: more answers, more stars (no free ride, no wall)', () => {
    const avgStars = (p: number) => Array.from({ length: 40 }, (_, i) => i + 1).reduce((a, s) => a + play(answers(p, s * 7), s).stars, 0) / 40;
    expect(avgStars(1)).toBeGreaterThan(avgStars(0.7));
    expect(avgStars(0.7)).toBeGreaterThanOrEqual(avgStars(0.3));
    expect(avgStars(0.3)).toBeLessThan(1.5);
  });
  it('never opens a request the stage already satisfies', () => {
    for (let seed = 1; seed <= 10; seed++) {
      let run = startRun(POND_ACT, seed); let heard = new Set<Layer>();
      for (let bar = 0; bar < POND_ACT.bars && run.status === 'playing'; bar++) {
        const before = new Set(run.open.map((q) => q.id));
        heard = perfect(run, bar, heard); run = onBar(run, bar, heard);
        for (const q of run.open.filter((x) => !before.has(x.id))) {
          if (q.kind === 'enter') expect(heard.has(q.layer!)).toBe(false);
          if (q.kind === 'rest') expect(heard.has(q.layer!)).toBe(true);
          if (q.kind === 'full') expect(LAYERS.every((l) => heard.has(l))).toBe(false);
        }
      }
    }
  });
  it('escalates: the answer windows shrink and requests come closer together', () => {
    const run = play(perfect, 3);
    const opens = run.resolved.map((x) => x.bar);
    const gaps = opens.slice(1).map((b, i) => b - opens[i]!);
    expect(Math.max(...POND_ACT.phases.map((p) => p.window))).toBeGreaterThan(Math.min(...POND_ACT.phases.map((p) => p.window)) - 1);
    expect(gaps.slice(0, 3).reduce((a, b) => a + b, 0) / 3).toBeGreaterThan(gaps.slice(-3).reduce((a, b) => a + b, 0) / 3);
  });
  it('reads the audible layers from a real stage (muted singers do not count)', () => {
    const ofLayer = (l: Layer) => stage.creatures.find((c) => c.layer === l)!.id;
    let s = emptyStage();
    s = r(s, { kind: 'drop', creatureId: ofLayer('drums'), spot: 0 });
    s = r(s, { kind: 'drop', creatureId: ofLayer('bass'), spot: 1 });
    expect([...audibleLayers(stage, s)].sort()).toEqual(['bass', 'drums']);
    s = r(s, { kind: 'mute', creatureId: ofLayer('bass') });
    expect([...audibleLayers(stage, s)]).toEqual(['drums']);
  });
});
