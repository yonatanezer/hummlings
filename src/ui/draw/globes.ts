import type { Creature } from '../../core/types';
import { blinkOpen } from '../../core/anim';
import { IDLE_POSE, drawCreature } from './creature';
import type { SkPicture } from '@shopify/react-native-skia';
import { paint, radialPaint, STROKE, type Canvas, type SkiaApi, rect } from './common';

/** One world as a snow globe: its colours and the singers that live in it. */
/** `backdrop` is the world's own stage backdrop (sky, spotlights, floor, scenery) recorded at `stageW` x `stageH`; the globe shows its middle square. */
export interface GlobeWorld { id: string; glow: string; creatures: Creature[]; locked: boolean; backdrop: SkPicture; stageW: number; stageH: number }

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
 * What the air of each world is made of, moving inside its globe: fireflies over the pond, confetti and fairground lights at the fair,
 * drifting clouds, pulsing neon, falling snow. `u` is a deterministic 0..1 per particle so nothing needs a random number.
 */
function ambient(sk: SkiaApi, c: Canvas, id: string, x: number, y: number, r: number, t: number, alpha: number, glow: string) {
  'worklet';
  const u = (n: number) => { const a = Math.sin(n * 127.1) * 43758.5453; return a - Math.floor(a); };
  const s = t / 1000;
  if (id === 'pond') {
    for (let i = 0; i < 9; i++) { // fireflies
      const fx = x + (u(i) * 1.7 - 0.85) * r + Math.sin(s * 0.7 + i) * r * 0.12, fy = y - r * 0.2 + (u(i + 20) * 1.1 - 0.4) * r + Math.cos(s * 0.9 + i * 2) * r * 0.1;
      const g = 0.4 + 0.6 * Math.max(0, Math.sin(s * 1.6 + i * 1.9));
      c.drawCircle(fx, fy, r * 0.09, radialPaint(sk, fx, fy, r * 0.09, ['#FFF6A8', '#00000000'], g * 0.9 * alpha));
      c.drawCircle(fx, fy, Math.max(1, r * 0.016), paint(sk, '#FFFFFF', g * alpha));
    }
    for (let k = 0; k < 2; k++) { const q = (s * 0.4 + k * 0.5) % 1; c.drawOval(rect(x - r * 0.5 * q, y + r * 0.7 - r * 0.07 * q, r * q, r * 0.14 * q), paint(sk, '#FFFFFF', 0.35 * (1 - q) * alpha, STROKE, 1.5)); } // ripples
  } else if (id === 'fair') {
    for (let i = 0; i < 14; i++) { // confetti
      const q = (s * 0.18 + u(i)) % 1, cx = x + (u(i + 5) * 2 - 1) * r * 0.9 + Math.sin(s + i) * r * 0.06, cy = y - r + q * r * 2;
      c.save(); c.rotate(s * 90 + i * 40, cx, cy);
      c.drawRect(rect(cx - r * 0.03, cy - r * 0.015, r * 0.06, r * 0.03), paint(sk, ['#FF7A9C', '#FFD84D', '#5CC8FF', '#7BE07B'][i % 4]!, 0.9 * alpha));
      c.restore();
    }
    for (let i = 0; i < 7; i++) { const lx = x - r * 0.9 + i * r * 0.3, ly = y - r * 0.62 + Math.sin(i * 0.9) * r * 0.05, g = 0.5 + 0.5 * Math.sin(s * 3 + i); c.drawCircle(lx, ly, r * 0.045, paint(sk, i % 2 ? '#FFD84D' : '#FF7AA8', (0.5 + 0.5 * g) * alpha)); } // string lights
  } else if (id === 'clouds') {
    for (let i = 0; i < 4; i++) { // clouds drifting
      const px = x + (((s * 0.03 + u(i) * 1.4) % 1.4) - 0.7) * r * 2.2, py = y - r * 0.55 + (u(i + 9) - 0.2) * r * 0.9, w = r * (0.4 + u(i + 3) * 0.3);
      c.drawOval(rect(px - w, py - w * 0.28, w * 2, w * 0.56), paint(sk, '#FFFFFF', 0.45 * alpha));
      c.drawOval(rect(px - w * 0.5, py - w * 0.5, w, w * 0.7), paint(sk, '#FFFFFF', 0.45 * alpha));
    }
  } else if (id === 'neon') {
    for (let i = 0; i < 8; i++) { // lit windows and neon streaks flickering
      const g = 0.35 + 0.65 * Math.max(0, Math.sin(s * (1.2 + u(i) * 2) + i * 2.3));
      const wx = x - r * 0.8 + u(i + 2) * r * 1.6, wy = y - r * 0.8 + u(i + 7) * r * 0.9, col = ['#FF4DD2', '#4DE1FF', '#FFE14D'][i % 3]!;
      c.drawRect(rect(wx, wy, r * 0.09, r * 0.13), paint(sk, col, g * alpha));
    }
    const sx = x - r + ((s * 0.35) % 1) * r * 2;
    c.drawLine(sx, y - r * 0.5, sx + r * 0.35, y - r * 0.5, paint(sk, '#4DE1FF', 0.8 * alpha, STROKE, Math.max(1.5, r * 0.03)));
  } else { // frost: snow
    for (let i = 0; i < 24; i++) {
      const q = (s * (0.12 + u(i) * 0.1) + u(i + 40)) % 1, fx = x + (u(i + 11) * 2 - 1) * r + Math.sin(s * 0.8 + i) * r * 0.05, fy = y - r + q * r * 2;
      c.drawCircle(fx, fy, Math.max(1, r * (0.012 + u(i + 60) * 0.022)), paint(sk, '#FFFFFF', (0.5 + 0.4 * u(i)) * alpha));
    }
  }
  c.drawCircle(x, y, r, radialPaint(sk, x, y, r, ['#00000000', glow], 0.28 * alpha)); // the world's light tints the whole globe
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
    if (!still) ambient(sk, c, w.id, x, y, r, t, alpha, w.glow);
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
