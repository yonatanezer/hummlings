import { AlphaType, ColorType, Skia, type SkPicture } from '@shopify/react-native-skia';
import { Platform } from 'react-native';
import { HummlingsVideo } from '../../modules/hummlings-video';
import type { AudioEngine } from '../core/engine';
import type { Song } from '../core/timeline';
import type { Stage } from '../core/types';
import { VIDEO, buildVideoPlan, videoLayout, type VideoFrame } from '../core/videoPlan';
import { drawBackdrop, drawScene, type SceneInput } from '../ui/draw/scene';
import { fileSafeName, renderToFile, type ExportResult } from './exportSong';

export type VideoResult = ExportResult | 'saved';

/** Saving a stage video needs the native encoder, which only the Android build has so far. */
export const videoAvailable = (): boolean => Platform.OS === 'android' && HummlingsVideo !== null;

export interface VideoOptions {
  onProgress?: (fraction: number) => void; // 0..1 over the frames
  shouldCancel?: () => boolean;
}

/**
 * Turns a recorded song into an MP4 in the gallery: the stage is drawn frame by frame with the same code as the screen (off-screen, 30 fps),
 * the sound is the same offline render as the audio export, and the native module encodes and files it.
 */
export async function saveSongVideo(engine: AudioEngine, stage: Stage, song: Song, opts: VideoOptions = {}): Promise<VideoResult> {
  const native = HummlingsVideo;
  if (!native || Platform.OS !== 'android') return 'unavailable';
  const wav = await renderToFile(engine, stage, song);
  if (typeof wav === 'string') return wav;
  let started = false;
  try {
    const layout = videoLayout();
    const plan = buildVideoPlan(stage, song, layout);
    const surface = Skia.Surface.MakeOffscreen(layout.W, layout.H);
    if (!surface) return 'error';
    const canvas = surface.getCanvas();
    const emptyTray = (() => { const r = Skia.PictureRecorder(); r.beginRecording(Skia.XYWHRect(0, 0, 1, 1)); return r.finishRecordingAsPicture(); })();
    const backdrops = new Map<number, SkPicture>(); // the sky and floor never change (the neon windows re-roll every 1.8 s): record each once
    const backdropFor = (timeMs: number): SkPicture => {
      const bucket = stage.id === 'neon' ? Math.floor(timeMs / 1800) : 0;
      let pic = backdrops.get(bucket);
      if (!pic) {
        const rec = Skia.PictureRecorder();
        drawBackdrop(Skia, rec.beginRecording(Skia.XYWHRect(0, 0, layout.W, layout.H)), stage, layout, bucket);
        pic = rec.finishRecordingAsPicture();
        if (backdrops.size > 4) backdrops.clear();
        backdrops.set(bucket, pic);
      }
      return pic;
    };
    const sceneOf = (f: VideoFrame): SceneInput => ({
      layout, stage, placed: f.placed, muted: f.muted, solo: f.solo, drags: [], returning: [], scrollX: 0, beat: f.beat, timeMs: f.timeMs,
      reduceMotion: false, celebration: f.celebration, hint: false, recordingBeat: null, hintSlot: 0,
      backdrop: backdropFor(f.timeMs), trayPicture: emptyTray, trayK: 0, // the singer menu is slid away and not drawn
    });
    await native.begin(VIDEO.width, VIDEO.height, VIDEO.fps, wav.uri);
    started = true;
    const t0 = Date.now();
    const info = { width: VIDEO.width, height: VIDEO.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul };
    for (let i = 0; i < plan.frames; i++) {
      if (opts.shouldCancel?.()) { await native.cancel(); started = false; return 'cancelled'; }
      canvas.clear(Skia.Color('#1B1340'));
      drawScene(Skia, canvas, sceneOf(plan.frame(i)));
      surface.flush();
      const img = surface.makeImageSnapshot();
      const px = img.readPixels(0, 0, info);
      img.dispose();
      if (!px) throw new Error('no pixels');
      native.addFrame(px as Uint8Array); // synchronous: encodes inside the call
      if (i % 6 === 0) { opts.onProgress?.(i / plan.frames); await new Promise<void>((r) => setTimeout(r, 0)); } // let the progress bar and the cancel button breathe
    }
    opts.onProgress?.(1);
    console.log(`[video] ${plan.frames} frames drawn+encoded in ${Date.now() - t0} ms`);
    await native.finish(`Hummlings - ${fileSafeName(song.name)}`);
    started = false;
    return 'saved';
  } catch (e) {
    if (started) await native.cancel().catch(() => undefined);
    return /STORAGE|ENOSPC|space/i.test(String((e as { code?: string; message?: string })?.code ?? '') + String((e as Error)?.message ?? '')) ? 'storage' : 'error';
  } finally {
    try { wav.delete(); } catch { /* cache file already gone */ }
  }
}
