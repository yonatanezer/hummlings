import { useCallback } from 'react';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { FrameInfo } from 'react-native-reanimated';
import { drawGlobes, type GlobeRow, type GlobeWorld } from './draw/globes';

/** The row of snow globes of the home screen (see draw/globes.ts): live little worlds that roll to the middle when one is chosen. */
export function GlobesCanvas({ worlds, row, pos, dir, width, height, still }: { worlds: GlobeWorld[]; row: GlobeRow; pos: SharedValue<number>; dir: number; width: number; height: number; still: boolean }) {
  const time = useSharedValue(0);
  const base = useSharedValue(-1);
  const last = useSharedValue(0);
  const onFrame = useCallback((info: FrameInfo) => {
    'worklet';
    if (base.value < 0) base.value = info.timestamp - time.value;
    const t = info.timestamp - base.value;
    if (t - last.value < 33) return; // ~30 fps is plenty for gentle bobbing
    last.value = t;
    time.value = t;
  }, [base, time, last]);
  useFrameCallback(onFrame);
  const picture = useDerivedValue(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
    drawGlobes(Skia, canvas, worlds, row, pos.value, dir, time.value, still);
    return rec.finishRecordingAsPicture();
  });
  return <Canvas style={{ width, height }} pointerEvents="none"><Picture picture={picture} /></Canvas>;
}
