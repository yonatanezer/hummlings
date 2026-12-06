import type { Creature } from '../../core/types';
import { blinkOpen } from '../../core/anim';
import { IDLE_POSE, drawCreature } from './creature';
import type { SkPicture } from '@shopify/react-native-skia';
import { paint, radialPaint, STROKE, type Canvas, type SkiaApi, rect } from './common';

/** One world as a snow globe: its colours and the singers that live in it. */
/** `backdrop` is the world's own stage backdrop (sky, spotlights, floor, scenery) recorded at `stageW` x `stageH`; the globe shows its middle square. */
export interface GlobeWorld { glow: string; creatures: Creature[]; locked: boolean; backdrop: SkPicture; stageW: number; stageH: number }

/** Where the globes stand: the middle one's centre and radius, and the width between two neighbours. */
export interface GlobeRow { cx: number; cy: number; R: number }

/** Screen position and size of globe `i` while the row is at fractional position `pos` (dir: 1 = next world to the right, -1 = to the left). */
export function globeSpot(row: GlobeRow, i: number, pos: number, dir: number): { x: number; y: number; r: number; k: number } {
  'worklet';
  const d = i - pos, a = Math.abs(d);
  const k = Math.max(0.42, 1 - 0.34 * a);
  const off = a <= 1 ? a * row.R * 1.55 : row.R * 1.55 + (a - 1) * row.R * 1.05;
  const r = row.R * k;
  return { x: row.cx + dir * Math.sign(d) * off, y: row.cy + row.R - r, r, k };
}

/** A small padlock for a world that is not open yet. */
function padlock(sk: SkiaApi, c: Canvas, x: number, y: number, s: number, alpha: number) {
  'worklet';
  c.drawCircle(x, y, s * 0.95, paint(sk, '#1B1340', 0.9 * alpha));
  c.drawRRect(sk.RRectXY(rect(x - s * 0.42, y - s * 0.08, s * 0.84, s * 0.6), s * 0.1, s * 0.1), paint(sk, '#FFE8A3', alpha));
  c.drawArc(rect(x - s * 0.3, y - s * 0.62, s * 0.6, s * 0.72), 180, 180, false, paint(sk, '#FFE8A3', alpha, STROKE, Math.max(1.5, s * 0.14)));
}

/**
 * The home screen's row of snow globes: each holds a little live world (its sky, its floor, its singers bobbing about); the one in the middle is big and the others stand smaller on both sides.
 * `pos` is the (fractional) index of the world in the middle, so the row can roll from one to the next.
 */
export function drawGlobes(sk: SkiaApi, c: Canvas, worlds: GlobeWorld[], row: GlobeRow, pos: number, dir: number, t: number, still: boolean) {
  'worklet';
  const order = worlds.map((_, i) => i).sort((a, b) => Math.abs(b - pos) - Math.abs(a - pos));
  for (const i of order) {
    const w = worlds[i]!, { x, y, r, k } = globeSpot(row, i, pos, dir);
    const near = Math.max(0, 1 - Math.abs(i - pos));
    const alpha = Math.max(0.55, 1 - 0.22 * Math.abs(i - pos));
    // a soft glow behind the one in the middle
    if (near > 0.05) c.drawCircle(x, y, r * 1.45, radialPaint(sk, x, y, r * 1.45, [w.glow, '#00000000'], 0.35 * near));
    c.save();
    c.clipRRect(sk.RRectXY(rect(x - r, y - r, r * 2, r * 2), r, r), 1, true);
    // the world's real backdrop, its middle square scaled into the globe
    c.save();
    c.translate(x - r, y - r);
    c.scale((2 * r) / w.stageH, (2 * r) / w.stageH);
    c.translate(-(w.stageW - w.stageH) / 2, 0);
    c.drawPicture(w.backdrop);
    c.restore();
    if (alpha < 1) c.drawCircle(x, y, r, paint(sk, '#120C2E', 1 - alpha));
    // singers: three of them, each bobbing in its own rhythm
    const n = Math.min(3, w.creatures.length), S = r * 0.62;
    for (let j = 0; j < n; j++) {
      const bx = x + (j - (n - 1) / 2) * r * 0.62, by = y + r * 0.78 + (j === 1 ? -r * 0.06 : 0);
      const bob = still ? 0 : Math.abs(Math.sin(t / 420 + j * 1.7 + i)) * S * 0.12;
      c.drawOval(rect(bx - S * 0.34, by - S * 0.03, S * 0.68, S * 0.1), paint(sk, '#0A0620', 0.3 * alpha));
      drawCreature(sk, c, w.creatures[j]!, bx, by - bob, S, { ...IDLE_POSE, lift: 0, eyes: blinkOpen(t, i * 977 + j * 131), time: still ? 0 : t, alpha });
    }
    c.restore();
    // the glass
    c.drawCircle(x, y, r, paint(sk, '#FFFFFF', 0.7 * alpha, STROKE, Math.max(2, 3 * k)));
    c.drawOval(rect(x - r * 0.62, y - r * 0.8, r * 0.5, r * 0.22), paint(sk, '#FFFFFF', 0.22 * alpha));
    c.drawRRect(sk.RRectXY(rect(x - r * 0.72, y + r - 4, r * 1.44, Math.max(8, r * 0.16)), 5, 5), paint(sk, '#5B4AA8', alpha));
    if (w.locked && near < 0.6) padlock(sk, c, x + r * 0.62, y - r * 0.62, Math.max(9, r * 0.2), alpha);
  }
}
