import type { Combo, Stage } from '../../core/types';
import { IDLE_POSE, drawCreature } from './creature';
import { gradientPaint, mix, paint, STROKE, type Canvas, type SkiaApi, rect } from './common';
import { songIdentity, songLine } from '../../core/songs';
import { drawSongBadge, drawSongCritter, drawSongLine } from './songart';

/** One combo card: the 4 creatures side by side. Undiscovered = dark silhouettes; discovered = full colour. */
export function drawComboCard(sk: SkiaApi, c: Canvas, stage: Stage, combo: Combo, w: number, h: number, discovered: boolean, have: readonly string[] = [], variant?: string) {
  'worklet';
  c.drawRRect(sk.RRectXY(rect(0, 0, w, h), 18, 18), gradientPaint(sk, 0, 0, 0, h, [mix(stage.palette.sky, '#FFFFFF', 0.12), stage.palette.floor]));
  c.drawRRect(sk.RRectXY(rect(1, 1, w - 2, h - 2), 18, 18), paint(sk, stage.palette.glow, discovered ? 0.6 : 0.2, STROKE, 2));
  const S = Math.min(h * 0.62, w / 4.6);
  combo.creatureIds.forEach((id, i) => {
    const cr = stage.creatures.find((q) => q.id === id)!;
    const x = w * (0.14 + i * 0.24);
    // a singer that is on stage right now already shows in colour (an honest "you have this one"); the others stay silhouettes
    const there = discovered || have.includes(id);
    drawCreature(sk, c, cr, x, h * 0.78, S, there ? { ...IDLE_POSE, mouth: discovered ? 0.3 : 0 } : { ...IDLE_POSE, sat: 0, alpha: 0.35 });
  });
  { // every secret has its own badge: in colour once found, grey before
    const song = songIdentity(stage, combo.id), R = Math.min(h * 0.17, 16);
    drawSongBadge(sk, c, song.symbol, discovered ? song.color : '#8C88B0', R + 7, R + 7, R, discovered ? 1 : 0.7);
    if (discovered) drawSongLine(sk, c, songLine(stage.id, song.index), song.color, R * 2 + 16, 6, w - R * 2 - 28, h * 0.3, 1, 0.75, 2); // the picture of this song
    if (discovered) c.drawRRect(sk.RRectXY(rect(1, 1, w - 2, h - 2), 18, 18), paint(sk, song.color, 0.9, STROKE, 2.5));
  }
  if (discovered && variant) { // "my song": the child's own version, a second small creature in the colour of the singer that was swapped in
    const sub = stage.creatures.find((q) => q.id === variant), song = songIdentity(stage, combo.id), r = Math.min(h * 0.11, 11);
    if (sub) drawSongCritter(sk, c, song.symbol, sub.color, w - r * 1.6, h * 0.36, r, 0, 1);
  }
  if (!discovered) {
    // question mark made of shapes: no text needed
    c.drawCircle(w / 2, h * 0.5, 5, paint(sk, '#FFFFFF', 0.8));
  }
}
