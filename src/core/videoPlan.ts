import { computeLayout, type Layout, type Pt } from './layout';
import { stateAtBar, type Song } from './timeline';
import { TUNING, barSec } from './tuning';
import type { Stage } from './types';

/** Stage video format: landscape, sizes divisible by 16 (H.264 macroblocks), 30 fps is smooth enough for a bouncing toy and halves the encode time of 60. */
export const VIDEO = { width: 960, height: 448, fps: 30 } as const;

/** Plain-data description of one video frame (the app turns it into a SceneInput). */
export interface VideoFrame {
  timeMs: number;
  beat: number;
  placed: { id: string; spot: number; since: number; from: Pt }[];
  muted: Record<string, true>;
  solo: string | null;
  celebration: { celebrationId: string; creatureIds: string[]; startBeat: number } | null;
}

/** Layout used to draw the video: the normal stage layout, tall enough that its stage area (the part above the singer menu) is at least `VIDEO.height`; the frame is the top `VIDEO.height` rows, so the menu never shows. */
export function videoLayout(): Layout {
  let h = VIDEO.height;
  let l = computeLayout(VIDEO.width, h);
  while (l.stageH < VIDEO.height && h < 4000) { h += 2; l = computeLayout(VIDEO.width, h); }
  return l;
}

export const videoFrameCount = (bars: number, bpm: number, fps: number = VIDEO.fps): number => Math.ceil(bars * barSec(bpm) * fps - 1e-9);
export const frameTimeMs = (frame: number, fps: number = VIDEO.fps): number => (frame * 1000) / fps;
/** Audio samples (at `sampleRate`) that must have been fed to the encoder once `framesDone` frames are in, so sound and picture stay interleaved. */
export const audioSamplesFor = (framesDone: number, totalSamples: number, fps: number = VIDEO.fps, sampleRate: number = TUNING.sampleRate): number =>
  Math.min(totalSamples, Math.round((framesDone / fps) * sampleRate));

/** Builds every frame's state from the song timeline, mirroring what the player screen shows while the song plays. */
export function buildVideoPlan(stage: Stage, song: Song, layout: Layout, fps: number = VIDEO.fps): { frames: number; frame: (i: number) => VideoFrame } {
  const bars = song.bars;
  const barMs = barSec(stage.bpm) * 1000;
  const indexOf = new Map(stage.creatures.map((c, i) => [c.id, i]));
  // state per bar, with the moment each singer arrived (for its hop)
  const sinceOf = new Map<string, number>();
  const perBar = Array.from({ length: bars }, (_, bar) => {
    const s = stateAtBar(song, bar);
    const now = new Set(s.spots.filter((x): x is string => !!x));
    for (const id of [...sinceOf.keys()]) if (!now.has(id)) sinceOf.delete(id);
    for (const id of now) if (!sinceOf.has(id)) sinceOf.set(id, bar * barMs);
    const placed = s.spots.flatMap((id, spot) => id ? [{ id, spot, since: sinceOf.get(id)!, from: layout.slotPos[indexOf.get(id) ?? 0] ?? layout.spots[spot]! }] : []);
    return { placed, muted: s.muted, solo: s.solo };
  });
  const combos = song.events.flatMap((e) => ('combo' in e ? [{ bar: e.bar, combo: stage.combos.find((c) => c.id === e.combo) }] : [])).filter((e) => e.combo);
  const frames = videoFrameCount(bars, stage.bpm, fps);
  return {
    frames,
    frame: (i) => {
      const timeMs = frameTimeMs(i, fps);
      const beat = (timeMs / 1000) * (stage.bpm / 60);
      const bar = Math.min(bars - 1, Math.floor(beat / TUNING.beatsPerBar));
      const c = combos.filter((e) => e.bar <= bar && bar < e.bar + TUNING.celebrationBars).pop();
      return {
        timeMs, beat, ...perBar[Math.max(0, bar)]!,
        celebration: c ? { celebrationId: c.combo!.celebrationId, creatureIds: [...c.combo!.creatureIds], startBeat: c.bar * TUNING.beatsPerBar } : null,
      };
    },
  };
}
