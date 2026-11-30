import type { Layout } from '../../core/layout';
import { LAYER_COLORS, LAYERS } from '../../core/types';
import { gradientPaint, paint, radialPaint, STROKE, type Canvas, type SkiaApi, rect } from './common';

const rnd = (i: number): number => {
  'worklet';
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function star(sk: SkiaApi, c: Canvas, x: number, y: number, R: number, points: number, inner: number, p: ReturnType<typeof paint>) {
  'worklet';
  const b = sk.PathBuilder.Make();
  for (let i = 0; i < points * 2; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / points, d = i % 2 ? R * inner : R;
    if (i === 0) b.moveTo(x + Math.cos(ang) * d, y + Math.sin(ang) * d); else b.lineTo(x + Math.cos(ang) * d, y + Math.sin(ang) * d);
  }
  b.close();
  c.drawPath(b.build(), p);
}

function poly(sk: SkiaApi, c: Canvas, pts: number[], p: ReturnType<typeof paint>) {
  'worklet';
  const b = sk.PathBuilder.Make();
  b.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) b.lineTo(pts[i]!, pts[i + 1]!);
  b.close();
  c.drawPath(b.build(), p);
}

/** The glyph of a secret song alone, in one colour, about r wide (no words: a child reads the shape). */
export function drawSongGlyph(sk: SkiaApi, c: Canvas, symbol: string, x: number, y: number, r: number, color: string, alpha: number, hole = '#1A1249') {
  'worklet';
  const p = paint(sk, color, alpha);
  if (symbol === 'star') star(sk, c, x, y + r * 0.05, r, 5, 0.46, p);
  else if (symbol === 'spark') { star(sk, c, x, y, r, 4, 0.3, p); c.drawCircle(x + r * 0.72, y - r * 0.7, r * 0.16, p); c.drawCircle(x - r * 0.75, y + r * 0.68, r * 0.12, p); }
  else if (symbol === 'heart') {
    c.drawCircle(x - r * 0.42, y - r * 0.28, r * 0.5, p); c.drawCircle(x + r * 0.42, y - r * 0.28, r * 0.5, p);
    poly(sk, c, [x - r * 0.88, y - r * 0.02, x + r * 0.88, y - r * 0.02, x, y + r * 0.95], p);
  } else if (symbol === 'drop') {
    c.drawCircle(x, y + r * 0.28, r * 0.62, p);
    poly(sk, c, [x, y - r, x + r * 0.56, y + r * 0.02, x - r * 0.56, y + r * 0.02], p);
  } else if (symbol === 'leaf') {
    poly(sk, c, [x, y - r, x + r * 0.5, y - r * 0.5, x + r * 0.62, y + r * 0.1, x + r * 0.34, y + r * 0.66, x, y + r, x - r * 0.34, y + r * 0.66, x - r * 0.62, y + r * 0.1, x - r * 0.5, y - r * 0.5], p);
    c.drawLine(x, y - r * 0.6, x, y + r * 0.8, paint(sk, hole, alpha * 0.7, STROKE, Math.max(1.5, r * 0.12)));
  } else if (symbol === 'cloud') {
    c.drawCircle(x - r * 0.45, y + r * 0.12, r * 0.42, p); c.drawCircle(x + r * 0.5, y + r * 0.16, r * 0.38, p); c.drawCircle(x + r * 0.02, y - r * 0.2, r * 0.56, p);
    c.drawRRect(sk.RRectXY(rect(x - r * 0.86, y + r * 0.08, r * 1.74, r * 0.48), r * 0.24, r * 0.24), p);
  } else if (symbol === 'bolt') {
    poly(sk, c, [x + r * 0.22, y - r, x - r * 0.62, y + r * 0.12, x - r * 0.04, y + r * 0.12, x - r * 0.26, y + r, x + r * 0.62, y - r * 0.22, x + r * 0.04, y - r * 0.22], p);
  } else { // moon: a disc with a bite taken out
    c.drawCircle(x, y, r * 0.86, p);
    c.drawCircle(x + r * 0.42, y - r * 0.26, r * 0.7, paint(sk, hole, alpha));
  }
}

/** The badge of a secret song: a dark disc with a ring and the glyph in the song's colour. */
export function drawSongBadge(sk: SkiaApi, c: Canvas, symbol: string, color: string, x: number, y: number, R: number, alpha: number) {
  'worklet';
  c.drawCircle(x, y, R * 1.5, radialPaint(sk, x, y, R * 1.5, [color, '#00000000'], 0.4 * alpha));
  c.drawCircle(x, y, R, paint(sk, '#1A1249', 0.96 * alpha));
  c.drawCircle(x, y, R, paint(sk, color, alpha, STROKE, Math.max(2, R * 0.12)));
  drawSongGlyph(sk, c, symbol, x, y, R * 0.56, color, alpha);
}

/**
 * "How close" at the top of a find level: the badge of the song that is looked for, then one lamp per group (drums, bass, melody, voice) in the group's colour.
 * A lamp shines when the right singer of that group stands on the stage. All four: the song is found.
 */
export function drawSongMeter(sk: SkiaApi, c: Canvas, l: Layout, symbol: string, color: string, lamps: readonly boolean[], y: number, timeMs: number, since: number, reduce: boolean) {
  'worklet';
  const r = 15 * l.u, gap = 44 * l.u, R = 22 * l.u, n = lamps.length;
  const w = R * 2 + 18 * l.u + n * gap, bh = 2 * R + 10, bx = l.W / 2 - w / 2 - 8, by = y - bh / 2, bw = w + 16;
  c.drawRRect(sk.RRectXY(rect(bx, by + 4, bw, bh), bh / 2, bh / 2), paint(sk, '#000000', 0.35));
  c.drawRRect(sk.RRectXY(rect(bx, by, bw, bh), bh / 2, bh / 2), gradientPaint(sk, 0, by, 0, by + bh, ['#34277F', '#1A1249'], 0.97));
  c.drawRRect(sk.RRectXY(rect(bx, by, bw, bh), bh / 2, bh / 2), paint(sk, color, 0.75, STROKE, 2.5));
  const have = lamps.filter((v) => v).length;
  const pulse = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(timeMs / 300);
  const pop = reduce ? 0 : Math.max(0, 1 - (timeMs - since) / 500); // the meter jumps when a lamp changes
  drawSongBadge(sk, c, symbol, color, bx + 8 + R, y, R * (1 + 0.12 * pop) * (have === n ? 1 + 0.06 * pulse : 1), 1);
  for (let i = 0; i < n; i++) {
    const x = bx + 8 + R * 2 + 18 * l.u + gap * (i + 0.5) - 4 * l.u;
    const col = LAYER_COLORS[LAYERS[i]!];
    if (lamps[i]) {
      c.drawCircle(x, y, r * 1.9, radialPaint(sk, x, y, r * 1.9, [col, '#00000000'], 0.5 + 0.25 * pulse));
      c.drawCircle(x, y, r * (1 + 0.25 * pop), paint(sk, col, 1));
      c.drawCircle(x - r * 0.3, y - r * 0.32, r * 0.3, paint(sk, '#FFFFFF', 0.7));
      c.drawCircle(x, y, r * (1 + 0.25 * pop), paint(sk, '#FFFFFF', 0.95, STROKE, 2.5));
    } else {
      c.drawCircle(x, y, r, paint(sk, '#0C0830', 0.9));
      c.drawCircle(x, y, r, paint(sk, col, 0.45 + 0.2 * pulse, STROKE, 2.6));
    }
  }
}

/** The secret was found: its badge grows in the middle of the stage (instead of a plain star). k: beats since the celebration began. */
export function drawSongBanner(sk: SkiaApi, c: Canvas, l: Layout, symbol: string, color: string, k: number) {
  'worklet';
  if (k < 0 || k >= 6) return;
  const sc = Math.min(1, k * 2) * (1 + 0.05 * Math.sin(k * 6)), a = Math.min(1, (6 - k) / 1.5);
  const cx = l.W / 2, cy = l.stageH * 0.3, R = Math.min(l.W, l.H) * 0.12 * sc;
  for (let i = 0; i < 8; i++) { // rays in the song's colour
    const ang = (i * Math.PI) / 4 + k * 0.25;
    c.drawLine(cx + Math.cos(ang) * R * 1.25, cy + Math.sin(ang) * R * 1.25, cx + Math.cos(ang) * R * 1.75, cy + Math.sin(ang) * R * 1.75, paint(sk, color, 0.8 * a, STROKE, 5));
  }
  drawSongBadge(sk, c, symbol, color, cx, cy, R, a);
}

/**
 * The song wakes the world: while a found secret plays, the stage takes the song's mood.
 * lullaby: night falls and more stars come out; calm: slow soft waves of light; rhythmic: rings jump from the floor on every beat; magical: sparks rise; bright: warm rays from above.
 * f: 0..1 fade (in at the start of the celebration, out at its end).
 */
export function drawSongMood(sk: SkiaApi, c: Canvas, l: Layout, mood: string, color: string, timeMs: number, beat: number, f: number, reduce: boolean) {
  'worklet';
  if (f <= 0) return;
  const t = timeMs / 1000, W = l.W, H = l.stageH;
  if (mood === 'lullaby') {
    c.drawRect(rect(0, 0, W, H), paint(sk, '#050A2E', 0.5 * f));
    for (let i = 0; i < 26; i++) {
      const tw = reduce ? 0.7 : 0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.7);
      c.drawCircle(rnd(i) * W, rnd(i + 40) * H * 0.55, 1.2 + rnd(i + 80) * 1.8, paint(sk, '#FFFFFF', (0.35 + 0.6 * tw) * f));
    }
  } else if (mood === 'calm') {
    for (let i = 0; i < 3; i++) {
      const y = H * (0.2 + i * 0.16) + (reduce ? 0 : Math.sin(t * 0.5 + i * 2) * H * 0.04);
      const x = W * 0.5 + (reduce ? 0 : Math.sin(t * 0.3 + i) * W * 0.12);
      c.drawOval(rect(x - W * 0.6, y - H * 0.09, W * 1.2, H * 0.18), radialPaint(sk, x, y, W * 0.6, [color, '#00000000'], 0.3 * f));
    }
  } else if (mood === 'rhythmic') {
    const ph = reduce ? 0.5 : beat - Math.floor(beat);
    for (let i = 0; i < 3; i++) {
      const k = (ph + i / 3) % 1, x = W * (0.25 + i * 0.25), y = H * 0.9;
      c.drawOval(rect(x - W * 0.16 * k, y - H * 0.07 * k, W * 0.32 * k, H * 0.14 * k), paint(sk, color, (1 - k) * 0.75 * f, STROKE, 5));
    }
    c.drawRect(rect(0, 0, W, H), paint(sk, color, 0.1 * (1 - ph) * f));
  } else if (mood === 'magical') {
    for (let i = 0; i < 22; i++) {
      const k = reduce ? rnd(i + 7) : (t * (0.12 + rnd(i) * 0.14) + rnd(i + 20)) % 1;
      const x = rnd(i + 50) * W + (reduce ? 0 : Math.sin(t * 1.2 + i) * 12), y = H * (0.95 - k * 0.9);
      star(sk, c, x, y, 5 + rnd(i + 90) * 8, 4, 0.3, paint(sk, i % 3 ? color : '#FFFFFF', Math.sin(k * Math.PI) * 0.9 * f));
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const ang = Math.PI * (0.2 + i * 0.1) + (reduce ? 0 : Math.sin(t * 0.6 + i) * 0.04);
      const b = sk.PathBuilder.Make();
      b.moveTo(W / 2 - 8, -4); b.lineTo(W / 2 + 8, -4);
      b.lineTo(W / 2 + Math.cos(ang) * H * 1.3 + W * 0.04, Math.sin(ang) * H * 1.3); b.lineTo(W / 2 + Math.cos(ang) * H * 1.3 - W * 0.04, Math.sin(ang) * H * 1.3);
      b.close();
      c.drawPath(b.build(), paint(sk, color, 0.13 * f));
    }
  }
}

/**
 * The creature of a secret song: every found secret hatches a small round friend in the colour of the song that wears the symbol of the song on a stalk.
 * It lives on the map of the world from then on. hop: 0..1 how high it is in its jump; alpha fades it in and out.
 */
export function drawSongCritter(sk: SkiaApi, c: Canvas, symbol: string, color: string, x: number, y: number, r: number, hop: number, alpha: number, blink = false) {
  'worklet';
  const by = y - r - hop * r * 0.9, sq = hop < 0.15 ? 0.9 : 1; // a little squash on the ground
  c.drawOval(rect(x - r * (0.9 - 0.3 * hop), y - r * 0.12, r * (1.8 - 0.6 * hop), r * 0.26), paint(sk, '#000000', 0.28 * alpha));
  // feet
  c.drawOval(rect(x - r * 0.62, by + r * 0.72 * sq, r * 0.5, r * 0.3), paint(sk, color, alpha));
  c.drawOval(rect(x + r * 0.12, by + r * 0.72 * sq, r * 0.5, r * 0.3), paint(sk, color, alpha));
  // a stalk that carries the symbol of the song
  c.drawLine(x, by - r * 0.8 * sq, x + r * 0.1, by - r * 1.35, paint(sk, color, alpha, STROKE, Math.max(2, r * 0.12)));
  c.drawCircle(x + r * 0.1, by - r * 1.55, r * 0.46, paint(sk, '#1A1249', 0.95 * alpha));
  c.drawCircle(x + r * 0.1, by - r * 1.55, r * 0.46, paint(sk, color, alpha, STROKE, Math.max(1.5, r * 0.08)));
  drawSongGlyph(sk, c, symbol, x + r * 0.1, by - r * 1.55, r * 0.27, color, alpha);
  // body
  c.drawOval(rect(x - r, by - r * sq, r * 2, r * 2 * sq), radialPaint(sk, x - r * 0.3, by - r * 0.4, r * 1.6, ['#FFFFFF', color, color], alpha));
  c.drawOval(rect(x - r, by - r * sq, r * 2, r * 2 * sq), paint(sk, '#1A1249', 0.35 * alpha, STROKE, Math.max(1.5, r * 0.07)));
  c.drawOval(rect(x - r * 0.55, by + r * 0.1, r * 1.1, r * 0.7 * sq), paint(sk, '#FFFFFF', 0.28 * alpha)); // belly
  // face
  if (blink) {
    c.drawLine(x - r * 0.5, by - r * 0.1, x - r * 0.2, by - r * 0.1, paint(sk, '#1A1249', alpha, STROKE, Math.max(1.5, r * 0.09)));
    c.drawLine(x + r * 0.2, by - r * 0.1, x + r * 0.5, by - r * 0.1, paint(sk, '#1A1249', alpha, STROKE, Math.max(1.5, r * 0.09)));
  } else {
    c.drawCircle(x - r * 0.35, by - r * 0.1, r * 0.17, paint(sk, '#1A1249', alpha)); c.drawCircle(x + r * 0.35, by - r * 0.1, r * 0.17, paint(sk, '#1A1249', alpha));
    c.drawCircle(x - r * 0.3, by - r * 0.16, r * 0.06, paint(sk, '#FFFFFF', alpha)); c.drawCircle(x + r * 0.4, by - r * 0.16, r * 0.06, paint(sk, '#FFFFFF', alpha));
  }
  c.drawCircle(x - r * 0.6, by + r * 0.15, r * 0.13, paint(sk, '#FF8FB0', 0.6 * alpha)); c.drawCircle(x + r * 0.6, by + r * 0.15, r * 0.13, paint(sk, '#FF8FB0', 0.6 * alpha));
  c.drawOval(rect(x - r * 0.1, by + r * 0.08, r * 0.2, r * 0.14), paint(sk, '#1A1249', alpha)); // a small open mouth: it sings
}

/**
 * A found secret hatches its creature: after the badge (see drawSongBanner) the creature pops out where the badge stood, hops to the beat until the celebration ends, then walks off towards the map.
 * k: beats since the celebration began; total: its length in beats.
 */
export function drawSongHatch(sk: SkiaApi, c: Canvas, l: Layout, symbol: string, color: string, k: number, total: number, reduce: boolean) {
  'worklet';
  if (k < 5.2 || k >= total) return;
  const pop = Math.min(1, (k - 5.2) / 0.8), out = Math.min(1, Math.max(0, total - k) / 1.5);
  const sc = pop < 1 ? 1 + 0.3 * Math.sin(pop * Math.PI) : 1; // a pop as it hatches
  const r = Math.min(l.W, l.H) * 0.075 * pop * sc;
  const x = l.W * 0.2 - (1 - out) * l.W * 0.12, y = l.stageH * 0.46 + r; // to the side of the band, clear of the lamps and the buttons at the top
  if (pop < 1) for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, d = r * (1.2 + 1.2 * pop); c.drawCircle(x + Math.cos(a) * d, y - r + Math.sin(a) * d, 4 * (1 - pop) + 1, paint(sk, color, 1 - pop)); }
  const ph = k - Math.floor(k);
  drawSongCritter(sk, c, symbol, color, x, y, r, reduce ? 0 : Math.sin(ph * Math.PI), out, ph > 0.9);
}

/** The creatures of the found secrets on the map of the world: a row along the bottom, each hopping in its own time. */
export function drawSongCritters(sk: SkiaApi, c: Canvas, W: number, H: number, t: number, critters: readonly { symbol: string; color: string }[], since: number, reduce: boolean) {
  'worklet';
  const n = critters.length;
  if (n === 0) return;
  const r = Math.max(14, Math.min(H * 0.055, W * 0.03)), gap = Math.min(r * 3.4, (W * 0.8) / n);
  for (let i = 0; i < n; i++) {
    const a = Math.min(1, Math.max(0, (t - since - 300 - i * 90) / 300));
    if (a <= 0) continue;
    const x = W / 2 + (i - (n - 1) / 2) * gap, y = H * 0.955;
    const ph = ((t / 1000) * 0.9 + i * 0.37) % 2; // a hop, then a rest
    drawSongCritter(sk, c, critters[i]!.symbol, critters[i]!.color, x, y, r, reduce || ph > 1 ? 0 : Math.sin(ph * Math.PI), a, ((t / 1000 + i * 1.3) % 3.2) > 3.05);
  }
}

/**
 * The song as a drawing: every secret has its own line (core/songs.ts songLine). While the secret plays the line is drawn across the sky, note by note;
 * the finished line is the picture of that song (the book shows it on the card). vals: heights 0..1; progress: 0..1 how much of it is drawn.
 */
export function drawSongLine(sk: SkiaApi, c: Canvas, vals: readonly number[], color: string, x: number, y: number, w: number, h: number, progress: number, alpha: number, stroke: number) {
  'worklet';
  const n = vals.length;
  if (n < 2 || progress <= 0 || alpha <= 0) return;
  const SUB = 8, total = (n - 1) * SUB, upto = Math.max(1, Math.min(total, Math.floor(total * progress)));
  const b = sk.PathBuilder.Make();
  let lx = x, ly = y + h * (1 - vals[0]!);
  b.moveTo(lx, ly);
  for (let s = 1; s <= upto; s++) {
    const i = Math.min(n - 2, Math.floor((s - 1) / SUB)), f = (s - i * SUB) / SUB, e = (1 - Math.cos(Math.PI * f)) / 2; // an eased step between two notes
    lx = x + (w * s) / total; ly = y + h * (1 - (vals[i]! + (vals[i + 1]! - vals[i]!) * e));
    b.lineTo(lx, ly);
  }
  const path = b.build();
  c.drawPath(path, paint(sk, color, 0.3 * alpha, STROKE, stroke * 3));
  c.drawPath(path, paint(sk, color, alpha, STROKE, stroke));
  c.drawPath(path, paint(sk, '#FFFFFF', 0.7 * alpha, STROKE, Math.max(1, stroke * 0.3)));
  for (let i = 0; i < n; i++) { // a dot on every note that was already reached
    if (i * SUB > upto) break;
    c.drawCircle(x + (w * i) / (n - 1), y + h * (1 - vals[i]!), stroke * 0.9, paint(sk, '#FFFFFF', alpha));
  }
  if (progress < 1) { c.drawCircle(lx, ly, stroke * 2.6, radialPaint(sk, lx, ly, stroke * 2.6, ['#FFFFFF', '#00000000'], alpha)); c.drawCircle(lx, ly, stroke * 1.2, paint(sk, '#FFFFFF', alpha)); } // the pen
}
