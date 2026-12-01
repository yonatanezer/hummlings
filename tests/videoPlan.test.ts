import { describe, expect, it } from 'vitest';
import { loadStages } from '../scripts/qa-lib';
import { emptyStage, reduceStage } from '../src/core/stageState';
import { Recorder, maxBars, type Song } from '../src/core/timeline';
import { TUNING, barSec } from '../src/core/tuning';
import { VIDEO, audioSamplesFor, buildVideoPlan, frameTimeMs, videoFrameCount, videoLayout } from '../src/core/videoPlan';

const stage = loadStages()[0]!;
const a = stage.creatures[0]!.id, b = stage.creatures[5]!.id;
const combo = stage.combos[0]!;

function song(): Song {
  const s0 = reduceStage(emptyStage(), { kind: 'drop', creatureId: a, spot: 0 });
  const rec = new Recorder(0, 72, s0);
  rec.action(2, { kind: 'drop', creatureId: b, spot: 3 });
  rec.action(3, { kind: 'mute', creatureId: a });
  rec.combo(4, combo.id);
  return rec.finish(16, { id: 's', name: 'x', stageId: stage.id, createdAt: 0 })!;
}

describe('video plan', () => {
  it('frame count and times follow the song length', () => {
    const n = videoFrameCount(4, 96);
    expect(n).toBe(Math.ceil(4 * 2.5 * 30)); // 4 bars at 96 bpm = 10 s
    expect(frameTimeMs(30)).toBe(1000);
    expect(videoFrameCount(maxBars(84), 84) / VIDEO.fps).toBeLessThanOrEqual(180 + 1);
  });
  it('video format is divisible by 16', () => {
    expect(VIDEO.width % 16).toBe(0);
    expect(VIDEO.height % 16).toBe(0);
  });
  it('the layout stage area covers the whole frame and every spot is inside it', () => {
    const l = videoLayout();
    expect(l.W).toBe(VIDEO.width);
    expect(l.stageH).toBeGreaterThanOrEqual(VIDEO.height);
    for (const p of l.spots) { expect(p.y).toBeLessThan(VIDEO.height); expect(p.y - l.size * 1.5).toBeGreaterThan(0); }
  });
  it('audio is fed in step with the frames and never beyond the end', () => {
    expect(audioSamplesFor(30, 1e9)).toBe(TUNING.sampleRate);
    expect(audioSamplesFor(10_000, 12345)).toBe(12345);
    expect(audioSamplesFor(0, 100)).toBe(0);
  });
  it('maps the timeline onto frames: who stands where, since when, muted, celebration', () => {
    const sg = song();
    const layout = videoLayout();
    const plan = buildVideoPlan(stage, sg, layout);
    expect(plan.frames).toBe(videoFrameCount(sg.bars, stage.bpm));
    const barFrames = barSec(stage.bpm) * VIDEO.fps;
    const f0 = plan.frame(0);
    expect(f0.placed.map((p) => p.id)).toEqual([a]);
    expect(f0.timeMs).toBe(0);
    const f2 = plan.frame(Math.ceil(barFrames * 2 + 1));
    expect(f2.placed.map((p) => p.id).sort()).toEqual([a, b].sort());
    expect(f2.placed.find((p) => p.id === b)!.since).toBeCloseTo(2 * barSec(stage.bpm) * 1000, 3);
    expect(f2.placed.find((p) => p.id === a)!.since).toBe(0);
    expect(f2.muted[a]).toBeUndefined();
    expect(plan.frame(Math.ceil(barFrames * 3 + 1)).muted[a]).toBe(true);
    expect(plan.frame(Math.ceil(barFrames * 3 + 1)).celebration).toBeNull();
    const cf = plan.frame(Math.ceil(barFrames * 4 + 1));
    expect(cf.celebration).toEqual({ celebrationId: combo.celebrationId, creatureIds: [...combo.creatureIds], startBeat: 16 });
    expect(plan.frame(plan.frames - 1).beat).toBeLessThan(sg.bars * TUNING.beatsPerBar + 0.01);
  });
  it('the celebration ends after its bars', () => {
    const sg = song();
    sg.bars = 16;
    const plan = buildVideoPlan(stage, sg, videoLayout());
    const barFrames = barSec(stage.bpm) * VIDEO.fps;
    expect(plan.frame(Math.ceil(barFrames * (4 + TUNING.celebrationBars) + 1)).celebration).toBeNull();
    expect(plan.frame(Math.floor(barFrames * (4 + TUNING.celebrationBars) - 2)).celebration).not.toBeNull();
  });
});
