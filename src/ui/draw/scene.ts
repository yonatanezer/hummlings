import type { Creature, Stage } from '../../core/types';
import { LAYER_COLORS } from '../../core/types';
import { TUNING } from '../../core/tuning';
import { beatBounce, blinkOpen, breath, hop, onsetPulse } from '../../core/anim';
import type { Layout } from '../../core/layout';
import type { CoachCue } from '../../core/coach';
import type { LessonView } from '../../core/lesson';
import type { ScreenView } from '../../core/levelscreens';
import { IDLE_POSE, bodyDims, drawCreature, type Pose } from './creature';
import { gradientPaint, mix, freshPaint, paint, radialPaint, STROKE, type Canvas, type SkiaApi, rect } from './common';
import { coinArt, drawFloorRing, drawHand, qa, sparkle, unit, drawLevelMapScreen, drawDoneScreen, drawIntroScreen, drawBurstRing } from './levelart';
import { drawCelebration, danceOffset } from './celebrations';
import { drawSongBanner, drawSongCritters, drawSongGlyph, drawSongHatch, drawSongLandmarks, drawSongLine, drawSongMeter, drawSongMood } from './songart';
import { drawComboBanner, drawDecor, drawFloatingNotes, drawScenery, drawTaps, type TapEffect } from './scenery';
import { popupRects } from '../../core/layout';
import type { SkImage, SkPicture } from '@shopify/react-native-skia';

export interface PlacedCreature { id: string; spot: number; since: number; from: { x: number; y: number } }
export interface DragCreature { id: string; x: number; y: number }
export interface ReturningCreature { id: string; since: number; from: { x: number; y: number } }

/** Everything the scene needs for one frame. Plain data so it can live in a shared value. */
export interface SceneInput {
  layout: Layout;
  stage: Stage;
  placed: PlacedCreature[];
  muted: Record<string, true>;
  solo: string | null;
  drags: DragCreature[];
  returning: ReturningCreature[];
  scrollX: number;
  beat: number; // float, -1 before the clock starts
  timeMs: number;
  reduceMotion: boolean;
  celebration: { celebrationId: string; creatureIds: string[]; startBeat: number; song?: { symbol: string; color: string; mood: string; line?: number[] } } | null;
  hint: boolean; // first-run animated hand
  recordingBeat: number | null; // for the REC pulse (null = not recording)
  hintSlot: number;
  coach?: CoachCue | null; // the wordless coach: a hand that shows the next step
  taps?: TapEffect[]; // tap-the-scenery effects
  foundSongs?: number[]; // the secrets of this world that were found: each one wakes something in the landscape
  reward?: { progress: number; song?: { symbol: string; color: string } } | null; // ring that fills while a complete secret combo is being held
  backdrop?: SkPicture | null; // pre-recorded static sky/scenery (app only; headless renders draw it directly)
  trayPicture?: SkPicture | null; // pre-recorded singer menu (app only; headless renders draw it directly)
  backdropImage?: SkImage | null; // the backdrop rasterised once per change (app only): replaying its vector ops every frame was a large part of the UI-thread cost
  trayImage?: SkImage | null; // the singer menu rasterised once per change (app only)
  trayStrip?: SkImage | null; // the scrolling singers only, rasterised once at scroll 0 and slid by scrollX (app only)
  trayStripRatio?: number; // pixels per unit of that strip
  pixelRatio?: number; // device pixels per layout unit that the two images were rendered at
  trayK?: number; // 1 = singer menu shown, 0 = slid away (animated by the screen)
  popup?: { spot: number; creatureId: string; volume: number; solo: boolean } | null; // volume popup after a long press
  volumes?: Record<string, number>;
  screen?: ScreenView | null; // a full-screen moment of the levels: the map, the success card or the level banner
  lesson?: LessonView | null; // the first lesson of a world: dark groups in the menu, the lit one, and the coin counter
}

export function idHash(id: string): number {
  'worklet';
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h;
}

/** Twinkling stars: the only moving part of the sky, drawn each frame with one shared paint. */
export function drawStars(sk: SkiaApi, c: Canvas, l: Layout, timeMs: number) {
  'worklet';
  const { W } = l;
  const p = freshPaint(sk, '#FFFFFF', 1);
  for (let i = 0; i < 40; i++) {
    const r1 = Math.sin(i * 12.9898 + 1.7) * 43758.5453, r2 = Math.sin(i * 78.233 + 3.1) * 24634.6345;
    const x = (r1 - Math.floor(r1)) * W;
    const y = (r2 - Math.floor(r2)) * l.stageH * 0.6;
    const tw = 0.5 + 0.5 * Math.sin(timeMs / 900 + i);
    p.setAlphaf(0.3 + 0.5 * tw);
    c.drawCircle(x, y, 1 + (i % 3) * 0.6, p);
  }
}

/** Everything behind the singers that never moves: sky, spotlights, floor and each world's fixed scenery. Cached as a picture (see SceneCanvas). `bucket` only matters for neon (windows re-roll every 1.8 s). */
export function drawBackdrop(sk: SkiaApi, c: Canvas, st: Stage, l: Layout, bucket: number) {
  'worklet';
  const { W, H } = l;
  const pal = st.palette;
  c.drawRect(rect(0, 0, W, H), gradientPaint(sk, 0, 0, 0, l.stageH, [mix(pal.sky, '#0B0722', 0.5), pal.sky, mix(pal.sky, pal.floor, 0.5)]));
  // warm spotlights from above (about 20%)
  for (let i = 0; i < 3; i++) {
    const x = W * (0.25 + i * 0.25);
    const p = sk.PathBuilder.Make();
    p.moveTo(x - 6, 0); p.lineTo(x + 6, 0); p.lineTo(x + l.size * 1.1, l.stageH * 0.92); p.lineTo(x - l.size * 1.1, l.stageH * 0.92); p.close();
    c.drawPath(p.build(), gradientPaint(sk, 0, 0, 0, l.stageH, [pal.glow, '#00000000'], 0.2));
  }
  // stage floor: wide ellipse with a lit rim
  const floorY = l.stageH * 0.93;
  const fr = rect(-W * 0.05, floorY - l.H * 0.2, W * 1.1, l.H * 0.5);
  c.drawOval(fr, gradientPaint(sk, 0, floorY - l.H * 0.2, 0, floorY + l.H * 0.1, [mix(pal.floor, '#FFFFFF', 0.12), pal.floor]));
  c.drawOval(fr, paint(sk, pal.glow, 0.25, STROKE, 2));
  drawScenery(sk, c, st.id, l, pal, bucket * 1800, 'static');
}

/** A spot that is taken: just a ring, which pulses with the beat. */
function spotRing(sk: SkiaApi, c: Canvas, x: number, y: number, S: number, col: string, alpha: number) {
  'worklet';
  c.drawOval(rect(x - S * 0.46, y - S * 0.08, S * 0.92, S * 0.18), paint(sk, col, alpha, STROKE, 2.5));
}

/** An empty spot is a landing pad: a soft glowing disc, a clear ring and a flat plus. While the stage is young it breathes, so it reads as "put a singer here". */
function landingPad(sk: SkiaApi, c: Canvas, x: number, y: number, S: number, col: string, ringCol: string, pulse: number, young: boolean) {
  'worklet';
  c.drawOval(rect(x - S * 0.58, y - S * 0.15, S * 1.16, S * 0.34), radialPaint(sk, x, y + S * 0.01, S * 0.58, [mix(col, '#FFFFFF', 0.5), '#00000000'], 0.26 + 0.24 * pulse));
  c.drawOval(rect(x - S * 0.5, y - S * 0.1, S, S * 0.2), paint(sk, ringCol, 0.55 + 0.3 * pulse, STROKE, 3));
  const r = S * 0.07, a = (young ? 0.45 : 0.25) + 0.4 * pulse * (young ? 1 : 0);
  c.drawLine(x - r, y, x + r, y, paint(sk, ringCol, a, STROKE, 3));
  c.drawLine(x, y - r * 0.45, x, y + r * 0.45, paint(sk, ringCol, a, STROKE, 3));
}

function poseFor(cr: Creature, s: SceneInput, base: Partial<Pose>, bounce: boolean): Pose {
  'worklet';
  const seed = idHash(cr.id);
  const muted = s.muted[cr.id] === true;
  const b = bounce && !muted ? beatBounce(s.beat, s.reduceMotion) : { sx: 1, sy: 1 };
  const pulse = muted || s.reduceMotion ? 0 : onsetPulse(cr.onsets, s.beat);
  const br = s.reduceMotion ? 0.5 : breath(s.timeMs, (seed % 628) / 100);
  const dim = s.solo !== null && s.solo !== cr.id;
  return {
    ...IDLE_POSE,
    sx: b.sx * (1 - 0.01 * br),
    sy: b.sy * (1 + 0.015 * br),
    mouth: cr.layer === 'drums' ? pulse * 0.5 : pulse,
    eyes: s.reduceMotion ? 1 : blinkOpen(s.timeMs + (seed % 3000), seed),
    muted,
    alpha: dim ? TUNING.soloDimOpacity : 1,
    arms: pulse * (seed % 2 ? 1 : -1),
    glow: s.solo === cr.id ? 1 : 0,
    time: s.reduceMotion ? 0 : s.timeMs + (seed % 1000),
    level: s.volumes?.[cr.id] ?? 1,
    lift: !bounce || muted || s.reduceMotion ? 0 : pulse * s.layout.size * 0.07, // little hop on every sung/played note
    ...base,
  };
}

export function creatureFeet(s: SceneInput, id: string): { x: number; y: number } | null {
  'worklet';
  const p = s.placed.find((q) => q.id === id);
  return p ? s.layout.spots[p.spot]! : null;
}

/** The fixed part of the singer menu: dark panel, glow line and grab bar. Three cheap shapes, so it is drawn every frame. */
export function drawTrayPanel(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const { layout: l, stage } = s;
  c.drawRect(rect(0, l.tray.y, l.W, l.tray.h + 6), paint(sk, mix(stage.palette.sky, '#000000', 0.55), 0.94));
  c.drawRect(rect(0, l.tray.y, l.W, 2), paint(sk, stage.palette.glow, 0.25));
  c.drawRRect(sk.RRectXY(rect(l.W / 2 - 24, l.tray.y + 5, 48, 5), 2.5, 2.5), paint(sk, '#FFFFFF', 0.35)); // grab bar
}

/** Small pictogram of a singer kind: drum, wave, note, mouth. */
function drawLayerGlyph(sk: SkiaApi, c: Canvas, layer: string, x: number, y: number, col: string) {
  'worklet';
  const a = 0.95, u = 12;
  const P = () => paint(sk, col, a, STROKE, 3);
  if (layer === 'drums') {
    c.drawOval(rect(x - u, y - u * 0.2, u * 2, u * 0.9), P());
    c.drawLine(x - u * 0.5, y - u * 0.9, x, y - u * 0.1, P()); c.drawLine(x + u * 0.5, y - u * 0.9, x, y - u * 0.1, P());
  } else if (layer === 'bass') {
    const q = sk.PathBuilder.Make();
    q.moveTo(x - u, y); q.quadTo(x - u * 0.5, y - u * 1.6, x, y); q.quadTo(x + u * 0.5, y + u * 1.6, x + u, y);
    c.drawPath(q.build(), P());
  } else if (layer === 'melody') {
    c.drawCircle(x - u * 0.4, y + u * 0.6, u * 0.45, paint(sk, col, a));
    c.drawLine(x + u * 0.05, y + u * 0.6, x + u * 0.05, y - u * 0.9, P()); c.drawLine(x + u * 0.05, y - u * 0.9, x + u * 0.8, y - u * 0.5, P());
  } else {
    c.drawOval(rect(x - u * 0.8, y - u * 0.6, u * 1.6, u * 1.2), P());
    c.drawCircle(x, y + u * 0.15, u * 0.25, paint(sk, col, a));
  }
}

/** The scrolling part: group backdrops and singers, shifted by scrollX. With scrollX = 0 this is what the app rasterises once into a strip and slides. */
export function drawTrayStrip(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const { layout: l, stage } = s;
  c.save();
  c.clipRect(rect(0, l.tray.y + 2, Math.max(l.W, l.trayContentW + 2 * l.slot), l.tray.h), 1, true); // as wide as the whole row: the app rasterises it unscrolled
  const per = stage.creatures.length / 4;
  [0, 1, 2, 3].forEach((g) => {
    const a = l.slotPos[g * per]!, b = l.slotPos[g * per + per - 1]!;
    const layer = stage.creatures[g * per]!.layer;
    c.drawRRect(sk.RRectXY(rect(a.x - l.slot * 0.55 - s.scrollX, l.tray.y + (l.tray.h - l.lift) * 0.08, b.x - a.x + l.slot * 1.1, (l.tray.h - l.lift) * 0.84), 22, 22), paint(sk, LAYER_COLORS[layer], 0.2));
    c.drawRRect(sk.RRectXY(rect(a.x - l.slot * 0.55 - s.scrollX, l.tray.y + (l.tray.h - l.lift) * 0.08, b.x - a.x + l.slot * 1.1, (l.tray.h - l.lift) * 0.84), 22, 22), paint(sk, LAYER_COLORS[layer], 0.5, STROKE, 2));
    drawLayerGlyph(sk, c, layer, a.x - l.slot * 0.55 - s.scrollX + 16, l.tray.y + (l.tray.h - l.lift) * 0.08 + 17, LAYER_COLORS[layer]); // a picture says which kind of singer this group is
  });
  const trayS = Math.min(l.slot * 0.95, (l.tray.h - l.lift - 8) / 1.3); // leaves a little air above the tallest singer
  stage.creatures.forEach((cr, i) => {
    const p = l.slotPos[i]!;
    const standing = s.placed.some((q) => q.id === cr.id);
    const carried = s.drags.some((d) => d.id === cr.id);
    const base: Partial<Pose> = standing || carried ? { sat: 0, alpha: 0.22, mouth: 0, eyes: 1 } : { mouth: 0 };
    const pose = { ...IDLE_POSE, ...base, sx: 1, sy: 1 };
    drawCreature(sk, c, cr, p.x - s.scrollX, l.tray.y + l.tray.h - l.lift - 10, trayS, pose);
    if (standing && !carried) { // already on the stage: a small green tick, so "gone" is clear
      const bx = p.x - s.scrollX + l.slot * 0.28, by = l.tray.y + (l.tray.h - l.lift) * 0.3;
      c.drawCircle(bx, by, 10, paint(sk, '#5FE3C0'));
      c.drawLine(bx - 4.5, by + 0.5, bx - 1, by + 4, paint(sk, '#10282A', 1, STROKE, 2.6));
      c.drawLine(bx - 1, by + 4, bx + 5, by - 3.5, paint(sk, '#10282A', 1, STROKE, 2.6));
    }
  });
  c.restore();
}

/** The singer menu as one self-contained drawing (panel, group captions, singers). Static between touches, so the app records it once as a Picture. */
export function drawTray(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  drawTrayPanel(sk, c, s);
  drawTrayStrip(sk, c, s);
}

/** Countdown to a secret combo's celebration: a gold ring that fills, with a star that pulses on the beat. */
function drawRewardRing(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const l = s.layout, p = s.reward!.progress;
  const cx = l.W / 2, cy = Math.max(l.H * 0.2, 96), r = Math.max(30, l.size * 0.26);
  const pulse = s.reduceMotion ? 0 : Math.max(0, 1 - (s.beat % 1) * 3);
  c.drawCircle(cx, cy, r + 8 + pulse * 4, radialPaint(sk, cx, cy, r + 14, ['#FFE066', '#00000000'], 0.25 + 0.5 * p));
  c.drawCircle(cx, cy, r, paint(sk, '#1B1340', 0.92));
  c.drawCircle(cx, cy, r - 5, paint(sk, '#FFFFFF', 0.22, STROKE, 7));
  const ov = rect(cx - r + 5, cy - r + 5, (r - 5) * 2, (r - 5) * 2);
  c.drawArc(ov, -90, Math.max(1, 360 * p), false, paint(sk, s.reward!.song ? s.reward!.song.color : '#FFC857', 1, STROKE, 7));
  const sr = r * (0.5 + 0.06 * pulse);
  if (s.reward!.song) { drawSongGlyph(sk, c, s.reward!.song.symbol, cx, cy, sr * 0.95, s.reward!.song.color, 1, '#1B1340'); return; } // the symbol of the secret that is about to play
  const q = sk.PathBuilder.Make();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, d = k % 2 ? sr * 0.42 : sr; if (k === 0) q.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); else q.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
  q.close();
  c.drawPath(q.build(), paint(sk, '#FFE066'));
}

function drawVolumePopup(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const p = s.popup!;
  const r = popupRects(s.layout, p.spot);
  const cr = s.stage.creatures.find((q) => q.id === p.creatureId);
  const col = cr ? LAYER_COLORS[cr.layer] : '#FFC857';
  c.drawRRect(sk.RRectXY(rect(r.panel.x, r.panel.y, r.panel.w, r.panel.h), 18, 18), paint(sk, '#1B1340', 0.94));
  c.drawRRect(sk.RRectXY(rect(r.panel.x, r.panel.y, r.panel.w, r.panel.h), 18, 18), paint(sk, '#FFFFFF', 0.3, STROKE, 2));
  // solo star button
  const cx = r.solo.x + r.solo.w / 2, cy = r.solo.y + r.solo.h / 2, rr = r.solo.w * 0.4;
  c.drawCircle(cx, cy, rr, paint(sk, p.solo ? '#FFC857' : '#33276E', 1));
  const q = sk.PathBuilder.Make();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, d = k % 2 ? rr * 0.4 : rr * 0.78; if (k === 0) q.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); else q.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
  q.close();
  c.drawPath(q.build(), paint(sk, p.solo ? '#7A4A00' : '#FFE066'));
  // slider
  const tw = r.slider.w * 0.34, tx = r.slider.x + (r.slider.w - tw) / 2;
  c.drawRRect(sk.RRectXY(rect(tx, r.slider.y, tw, r.slider.h), tw / 2, tw / 2), paint(sk, '#FFFFFF', 0.18));
  const fh = r.slider.h * p.volume;
  c.drawRRect(sk.RRectXY(rect(tx, r.slider.y + r.slider.h - fh, tw, fh), tw / 2, tw / 2), paint(sk, col, 1));
  c.drawCircle(r.slider.x + r.slider.w / 2, r.slider.y + r.slider.h - fh, r.slider.w * 0.3, paint(sk, '#FFFFFF', 1));
}

/** First-run: an animated hand drags a creature from the tray to the stage; repeats every 4 s. */
function drawHintHand(sk: SkiaApi, c: Canvas, s: SceneInput, byId: Record<string, Creature>) {
  'worklet';
  const l = s.layout;
  const t = (s.timeMs % 4000) / 4000;
  const from = { x: l.slotPos[s.hintSlot]!.x - s.scrollX, y: l.slotPos[s.hintSlot]!.y };
  const to = { x: l.spots[2]!.x, y: l.spots[2]!.y - l.size * 0.4 };
  const move = Math.min(1, Math.max(0, (t - 0.15) / 0.55));
  const e = move * move * (3 - 2 * move);
  const x = from.x + (to.x - from.x) * e;
  const y = from.y + (to.y - from.y) * e - Math.sin(e * Math.PI) * l.size * 0.25;
  const fade = t < 0.08 ? t / 0.08 : t > 0.88 ? (1 - t) / 0.12 : 1;
  const cr = Object.values(byId).find((q) => q.id === s.stage.creatures[s.hintSlot]!.id);
  if (cr && move > 0) drawCreature(sk, c, cr, x, y + l.size * 0.45, l.size * 0.9, { ...IDLE_POSE, alpha: 0.85 * fade });
  // finger
  const pressed = move > 0 && move < 1 ? 1 : 0;
  drawHand(sk, c, x, y, l.u * 1.05, pressed, fade, l.H);
  c.drawCircle(x, y, 38 + 6 * Math.sin(t * 40), paint(sk, '#FFFFFF', 0.35 * fade * (1 - move), STROKE, 2));
}

/**
 * The wordless coach for children who cannot read: a hand that shows the next step.
 * 'drag': a singer is carried from the tray to a spot (the slot pulses first); 'tap': a finger taps a singer on stage twice.
 */
function drawCoachHand(sk: SkiaApi, c: Canvas, s: SceneInput, cue: CoachCue, byId: Record<string, Creature>) {
  'worklet';
  const l = s.layout;
  if (cue.kind === 'slide') {
    // the volume slider is open: a finger drags its knob down (the singer gets quieter) or up
    const r = popupRects(l, cue.spot);
    const t = (s.timeMs % 2600) / 2600;
    const dir = cue.dir ?? 1;
    const move = Math.min(1, Math.max(0, (t - 0.2) / 0.55));
    const e = move * move * (3 - 2 * move);
    const x = r.slider.x + r.slider.w / 2;
    const y0 = r.slider.y + r.slider.h * (dir > 0 ? 0.1 : 0.9), y1 = r.slider.y + r.slider.h * (dir > 0 ? 0.9 : 0.1);
    const y = y0 + (y1 - y0) * e;
    const fade = t < 0.08 ? t / 0.08 : t > 0.9 ? (1 - t) / 0.1 : 1;
    c.drawLine(x, y0, x, y, paint(sk, '#FFE8A3', 0.6 * fade, STROKE, 7));
  drawHand(sk, c, x, y, l.u * 1.05, 0, fade, l.H);
    return;
  }
  if (cue.kind === 'solo') {
    // the star of the open volume panel: a finger taps it
    const r = popupRects(l, cue.spot);
    const t = (s.timeMs % 2200) / 2200;
    const k = (t * 2) % 1;
    const press = k > 0.25 && k < 0.6 ? Math.sin(((k - 0.25) / 0.35) * Math.PI) : 0;
    const x = r.solo.x + r.solo.w / 2 + 6, y = r.solo.y + r.solo.h / 2 + 8 + (1 - press) * l.size * 0.2;
    const fade = t > 0.9 ? (1 - t) / 0.1 : 1;
    const glow = 0.5 + 0.5 * Math.sin(s.timeMs / 200);
    c.drawCircle(r.solo.x + r.solo.w / 2, r.solo.y + r.solo.h / 2, r.solo.w * (0.55 + 0.08 * glow), paint(sk, '#FFE8A3', 0.8 * fade, STROKE, 4));
  drawHand(sk, c, x, y, l.u * 1.05, press, fade, l.H);
    return;
  }
  if (cue.kind === 'hold') {
    // press and hold: the finger stays down while a ring fills, then the volume slider opens beside the singer
    const t = (s.timeMs % 3600) / 3600;
    const p = l.spots[cue.spot]!;
    const x = p.x + l.size * 0.1, y = p.y - l.size * 0.5;
    const fade = t > 0.92 ? (1 - t) / 0.08 : 1;
    const fill = Math.min(1, Math.max(0, (t - 0.1) / 0.45));
  drawHand(sk, c, x, y, l.u * 1.05, 0, fade, l.H);
    c.drawCircle(x, y, 28 + fill * 22, paint(sk, '#FFE8A3', (0.25 + 0.5 * (1 - fill)) * fade, STROKE, 4));
    if (t > 0.55) {
      const open = Math.min(1, (t - 0.55) / 0.12);
      const tx = p.x + l.size * 0.62, top = y - l.size * 0.45, hh = l.size * 0.9;
      c.drawRRect(sk.RRectXY(rect(tx - 5, top, 10, hh), 5, 5), paint(sk, '#FFFFFF', 0.35 * open * fade));
      const kk = Math.min(1, Math.max(0, (t - 0.68) / 0.22));
      const knob = top + hh * (0.15 + 0.7 * (cue.dir === -1 ? 1 - kk : kk));
      c.drawCircle(tx, knob, 13, paint(sk, '#FFE8A3', open * fade));
    }
    return;
  }
  if (cue.kind === 'swipe') {
    // a finger slides the singer menu towards the group that is out of sight
    const t = (s.timeMs % 2400) / 2400;
    const dir = cue.dir ?? 1;
    const move = Math.min(1, Math.max(0, (t - 0.15) / 0.6));
    const e = move * move * (3 - 2 * move);
    const x0 = l.W * (dir > 0 ? 0.72 : 0.28), x1 = l.W * (dir > 0 ? 0.28 : 0.72);
    const x = x0 + (x1 - x0) * e, y = l.tray.y + (l.tray.h - l.lift) * 0.45;
    const fade = t < 0.08 ? t / 0.08 : t > 0.88 ? (1 - t) / 0.12 : 1;
    c.drawLine(x0, y, x, y, paint(sk, '#FFE8A3', 0.55 * fade, STROKE, 7));
  drawHand(sk, c, x, y, l.u * 1.05, (move > 0 && move < 1 ? 1 : 0), fade, l.H);
    return;
  }
  if (cue.kind === 'tap') {
    const t = (s.timeMs % 2600) / 2600;
    const k = (t * 2) % 1; // two taps per loop
    const press = k > 0.25 && k < 0.6 ? Math.sin(((k - 0.25) / 0.35) * Math.PI) : 0;
    const p = l.spots[cue.spot]!;
    const x = p.x + l.size * 0.12, y = p.y - l.size * 0.5 + (1 - press) * l.size * 0.28;
    const fade = t > 0.9 ? (1 - t) / 0.1 : 1;
  drawHand(sk, c, x, y, l.u * 1.05, press, fade, l.H);
    if (press > 0.5) c.drawCircle(x, y, 30 + (press - 0.5) * 70, paint(sk, '#FFFFFF', 0.5 * (1 - press) * 2 * fade, STROKE, 3));
    return;
  }
  const t = (s.timeMs % 4000) / 4000;
  const from = { x: l.slotPos[cue.slot]!.x - s.scrollX, y: l.slotPos[cue.slot]!.y };
  const to = { x: l.spots[cue.spot]!.x, y: l.spots[cue.spot]!.y - l.size * 0.4 };
  const move = Math.min(1, Math.max(0, (t - 0.15) / 0.55));
  const e = move * move * (3 - 2 * move);
  const x = from.x + (to.x - from.x) * e;
  const y = from.y + (to.y - from.y) * e - Math.sin(e * Math.PI) * l.size * 0.25;
  const fade = t < 0.08 ? t / 0.08 : t > 0.88 ? (1 - t) / 0.12 : 1;
  // the slot of the singer that moves glows, and the spot it goes to shows a ring, so the eye finds both ends
  const glow = 0.5 + 0.5 * Math.sin(s.timeMs / 220);
  c.drawCircle(from.x, from.y, l.slot * (0.55 + 0.05 * glow), paint(sk, '#FFE8A3', 0.5 * fade * (move < 0.05 ? 1 : 0.4), STROKE, 4));
  c.drawOval(rect(l.spots[cue.spot]!.x - l.size * 0.55, l.spots[cue.spot]!.y - l.size * 0.14, l.size * 1.1, l.size * 0.3), paint(sk, '#FFE8A3', 0.55 * fade, STROKE, 4));
  const cr = byId[s.stage.creatures[cue.slot]!.id];
  if (cr && move > 0) drawCreature(sk, c, cr, x, y + l.size * 0.45, l.size * 0.9, { ...IDLE_POSE, alpha: 0.85 * fade });
  const pressed = move > 0 && move < 1 ? 1 : 0;
  drawHand(sk, c, x, y, l.u * 1.05, pressed, fade, l.H);
  c.drawCircle(x, y, 38 + 6 * Math.sin(t * 40), paint(sk, '#FFFFFF', 0.35 * fade * (1 - move), STROKE, 2));
}

/** First lesson: the groups that may not be touched yet are dark, the lit one glows. Drawn on top of the (cached) singer strip, so it costs a few rectangles per frame. */
function drawLessonVeil(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const { layout: l, stage } = s, z = s.lesson!;
  if (!z.lit && !z.dim && !z.litIds) return;
  const per = stage.creatures.length / 4;
  const k = Math.min(1, Math.max(0, (s.timeMs - z.since) / 350));
  const pulse = s.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(s.timeMs / 260);
  if (z.litIds) {
    // level 5: only the singers that are needed shine, the rest of the menu is dark
    c.save();
    c.clipRect(rect(0, l.tray.y + 2, l.W, l.tray.h), 1, true);
    stage.creatures.forEach((cr, i) => {
      const x = l.slotPos[i]!.x - l.slot * 0.5 - s.scrollX;
      if (x > l.W || x + l.slot < 0) return;
      const y = l.tray.y + (l.tray.h - l.lift) * 0.1, w = l.slot - 3, h = (l.tray.h - l.lift) * 0.8;
      if (z.litIds!.includes(cr.id)) {
        c.drawRRect(sk.RRectXY(rect(x, y, w, h), 18, 18), paint(sk, '#FFE066', (0.12 + 0.12 * pulse) * k));
        c.drawRRect(sk.RRectXY(rect(x, y, w, h), 18, 18), paint(sk, '#FFE066', (0.6 + 0.4 * pulse) * k, STROKE, 4));
      } else c.drawRRect(sk.RRectXY(rect(x - 1, y - 1, w + 2, h + 2), 19, 19), paint(sk, '#05031A', 0.74));
    });
    c.restore();
    return;
  }
  c.save();
  c.clipRect(rect(0, l.tray.y + 2, l.W, l.tray.h), 1, true);
  [0, 1, 2, 3].forEach((g) => {
    const a = l.slotPos[g * per]!, b = l.slotPos[g * per + per - 1]!;
    const layer = stage.creatures[g * per]!.layer;
    const x = a.x - l.slot * 0.55 - s.scrollX, y = l.tray.y + (l.tray.h - l.lift) * 0.08, w = b.x - a.x + l.slot * 1.1, h = (l.tray.h - l.lift) * 0.84;
    if (z.lit && layer === z.lit) {
      c.drawRRect(sk.RRectXY(rect(x, y, w, h), 22, 22), paint(sk, '#FFE066', (0.1 + 0.1 * pulse) * k));
      c.drawRRect(sk.RRectXY(rect(x, y, w, h), 22, 22), paint(sk, '#FFE066', (0.55 + 0.45 * pulse) * k, STROKE, 4));
    } else c.drawRRect(sk.RRectXY(rect(x - 2, y - 2, w + 4, h + 4), 24, 24), paint(sk, '#05031A', layer === z.prev ? 0.74 * k : 0.74));
  });
  c.restore();
}

/** The coin counter at the top: one slot per step, in the colour of its group; a coin flies in from every singer that lands, and the slot it fills pops with a sparkle. */
function drawLessonCounter(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const l = s.layout, z = s.lesson!;
  const gap = 46 * l.u, r = 16 * l.u, cx = l.W / 2, y = z.topY;
  const FLY = 850, n = z.slots.length;
  if (z.song && z.lamps) { // a find level: the song's badge and the "how close" lamps instead of coin slots
    drawSongMeter(sk, c, l, z.song.symbol, z.song.color, z.lamps, y, s.timeMs, z.lampsSince ?? 0, s.reduceMotion);
    return;
  }
  const bx = cx - (n / 2) * gap - 2, bw = n * gap + 4, bh = 2 * r + 16, by = y - bh / 2;
  c.drawRRect(sk.RRectXY(rect(bx, by + 4, bw, bh), bh / 2, bh / 2), paint(sk, '#000000', 0.35));
  c.drawRRect(sk.RRectXY(rect(bx, by, bw, bh), bh / 2, bh / 2), gradientPaint(sk, 0, by, 0, by + bh, ['#34277F', '#1A1249'], 0.97));
  c.drawRRect(sk.RRectXY(rect(bx + 3, by + 3, bw - 6, bh * 0.42), bh * 0.2, bh * 0.2), paint(sk, '#FFFFFF', 0.1));
  c.drawRRect(sk.RRectXY(rect(bx, by, bw, bh), bh / 2, bh / 2), paint(sk, '#FFFFFF', 0.4, STROKE, 2));
  const pulse = s.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(s.timeMs / 300);
  for (let i = 0; i < n; i++) {
    const x = cx + (i - (n - 1) / 2) * gap;
    let flying = false, pop = 0, sinceLand = 9999;
    if (!s.reduceMotion) {
      for (const f of z.fx) {
        if (f.slot !== i) continue;
        const age = s.timeMs - f.t0;
        if (age < FLY) {
          flying = true;
          const e = Math.max(0, age) / FLY, ee = e * e * (3 - 2 * e);
          const fx = f.x + (x - f.x) * ee, fy = f.y + (y - f.y) * ee - Math.sin(ee * Math.PI) * l.size * 0.5;
          coinArt(sk, c, fx, fy, r * (1.5 - 0.5 * ee), 1, 0);
          c.drawCircle(fx, fy, r * 1.9, radialPaint(sk, fx, fy, r * 1.9, ['#FFE88A', '#00000000'], 0.4));
        } else if (age < FLY + 420) { pop = Math.sin(((age - FLY) / 420) * Math.PI); sinceLand = age - FLY; }
      }
    }
    if (i < z.done && !flying) {
      coinArt(sk, c, x, y, r * (1 + 0.45 * pop), 1, sinceLand < 420 ? sinceLand / 420 : 0);
      if (sinceLand < 420) drawBurstRing(sk, c, x, y, r * 2.2, sinceLand / 420, '#FFE88A');
    } else {
      const active = i === z.done;
      if (active) c.drawCircle(x, y, r * 1.5, radialPaint(sk, x, y, r * 1.5, [z.slots[i]!, '#00000000'], 0.35 + 0.25 * pulse));
      c.drawCircle(x, y, r, paint(sk, '#0C0830', 0.85));
      c.drawCircle(x, y, r, paint(sk, z.slots[i]!, active ? 0.7 + 0.3 * pulse : 0.45, STROKE, active ? 3.8 : 2.6));
    }
  }
}

/** Draws a pre-rasterised image 1:1 in device pixels (it was rendered at pixelRatio x the layout size). */
function drawRaster(c: Canvas, img: SkImage, ratio: number) {
  'worklet';
  c.save();
  c.scale(1 / ratio, 1 / ratio);
  c.drawImage(img, 0, 0);
  c.restore();
}

// Must stay below every helper it calls: the worklet transform captures a function when its definition is reached, so a helper declared later is undefined inside it.
export function drawScene(sk: SkiaApi, c: Canvas, s: SceneInput) {
  'worklet';
  const { layout: l, stage } = s;
  if (s.backdropImage) drawRaster(c, s.backdropImage, s.pixelRatio ?? 1); else if (s.backdrop) c.drawPicture(s.backdrop); else drawBackdrop(sk, c, stage, l, Math.floor(s.timeMs / 1800));
  if (stage.id === 'pond' || stage.id === 'neon' || stage.id === 'clouds') drawStars(sk, c, l, s.timeMs); // night worlds only: stars in the fair or the snow looked like noise
  drawScenery(sk, c, stage.id, l, stage.palette, s.timeMs, 'live');
  drawDecor(sk, c, stage.id, l, stage.palette, s.timeMs, s.reduceMotion ? 0 : s.beat);
  if (s.foundSongs && s.foundSongs.length) drawSongLandmarks(sk, c, stage.id, l, s.foundSongs, s.timeMs, s.reduceMotion);
  const byId: Record<string, Creature> = {};
  for (const cr of stage.creatures) byId[cr.id] = cr;
  const danceIds = s.celebration ? s.celebration.creatureIds : [];

  // spot rings; the spot a carried creature would land on lights up (drop target), empty spots show a "+" while the stage is young
  let target = -1;
  if (s.drags.length) {
    const d = s.drags[s.drags.length - 1]!;
    let best = Infinity;
    l.spots.forEach((p, i) => { const dist = Math.hypot(d.x - p.x, d.y - (p.y - l.size * 0.5)); if (dist < l.size * 0.62 && dist < best) { best = dist; target = i; } });
  }
  const ringCol = stage.id === 'frost' ? '#4F78B0' : stage.id === 'clouds' ? '#7A90C8' : stage.palette.glow; // dark enough to show on the pale floors
  const beatK = s.reduceMotion ? 0 : Math.max(0, 1 - (s.beat % 1) * 3);
  l.spots.forEach((p, i) => {
    const occupied = s.placed.some((q) => q.spot === i);
    if (i === target) {
      c.drawOval(rect(p.x - l.size * 0.55, p.y - l.size * 0.12, l.size * 1.1, l.size * 0.28), radialPaint(sk, p.x, p.y, l.size * 0.55, ['#FFFFFF', stage.palette.glow, '#00000000'], 0.6));
      c.drawOval(rect(p.x - l.size * 0.5, p.y - l.size * 0.09, l.size, l.size * 0.22), paint(sk, '#FFFFFF', 0.95, STROKE, 3));
    } else if (occupied) spotRing(sk, c, p.x, p.y, l.size, ringCol, 0.22 + 0.3 * beatK);
    else {
      const young = s.placed.length < 3 && !s.drags.length;
      const pulse = young && !s.reduceMotion ? 0.5 + 0.5 * Math.sin(s.timeMs / 450 + i * 0.9) : 0;
      landingPad(sk, c, p.x, p.y, l.size, stage.palette.glow, ringCol, pulse, young);
    }
  });

  // level 5: the singers still missing from the secret combo wait as grey silhouettes on their places
  if (s.lesson?.ghosts) {
    const gp = s.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(s.timeMs / 420);
    for (const g of s.lesson.ghosts) {
      const cr = byId[g.id], f = l.spots[g.spot];
      if (!cr || !f) continue;
      if (s.lesson.clue === 'color') { // only the colour of its group is known: a glowing orb with a ring, floating where the singer will stand
        const col = LAYER_COLORS[cr.layer], oy = f.y - l.size * 0.5, r = l.size * 0.36;
        c.drawCircle(f.x, oy, r * 2, radialPaint(sk, f.x, oy, r * 2, [col, '#00000000'], 0.3 + 0.25 * gp));
        c.drawCircle(f.x, oy, r * (0.95 + 0.08 * gp), paint(sk, col, 0.55 + 0.2 * gp));
        c.drawCircle(f.x, oy, r * (0.95 + 0.08 * gp), paint(sk, '#FFFFFF', 0.85, STROKE, 3));
        continue;
      }
      drawCreature(sk, c, cr, f.x, f.y, l.size, { ...IDLE_POSE, sat: 0, level: 0, eyes: 0, alpha: 0.34 + 0.16 * gp });
    }
  }

  // a spotlight on every singer that is playing (a muted one stands in the dark); while one singer is solo it has its own, stronger cone below
  if (!s.solo) {
    for (const pl of s.placed) {
      const cr = byId[pl.id];
      if (!cr || s.muted[pl.id] === true || s.drags.some((d) => d.id === pl.id)) continue;
      const k = Math.min(1, Math.max(0, (s.timeMs - pl.since - TUNING.hopMs) / 400)); // it switches on once the singer has landed
      if (k <= 0) continue;
      const f = l.spots[pl.spot]!, col = mix(LAYER_COLORS[cr.layer], '#FFFFFF', 0.55);
      const cone = sk.PathBuilder.Make();
      cone.moveTo(f.x - 7, 0); cone.lineTo(f.x + 7, 0); cone.lineTo(f.x + l.size * 0.5, f.y - 2); cone.lineTo(f.x - l.size * 0.5, f.y - 2); cone.close();
      c.drawPath(cone.build(), gradientPaint(sk, 0, 0, 0, f.y, ['#00000000', col], 0.24 * k));
      c.drawOval(rect(f.x - l.size * 0.74, f.y - l.size * 0.12, l.size * 1.48, l.size * 0.32), radialPaint(sk, f.x, f.y + l.size * 0.02, l.size * 0.74, [col, '#00000000'], (0.4 + 0.18 * beatK) * k));
    }
  }

  // solo spotlight cone
  if (s.solo) {
    const f = creatureFeet(s, s.solo);
    if (f) {
      const p = sk.PathBuilder.Make();
      p.moveTo(f.x - 8, 0); p.lineTo(f.x + 8, 0); p.lineTo(f.x + l.size * 0.9, f.y + 6); p.lineTo(f.x - l.size * 0.9, f.y + 6); p.close();
      c.drawRect(rect(0, 0, l.W, l.stageH), paint(sk, '#05031A', 0.45));
      c.drawPath(p.build(), gradientPaint(sk, 0, 0, 0, f.y, [stage.palette.glow, mix(stage.palette.glow, '#FFFFFF', 0.4)], 0.32));
      c.drawOval(rect(f.x - l.size * 0.7, f.y - l.size * 0.08, l.size * 1.4, l.size * 0.2), radialPaint(sk, f.x, f.y, l.size * 0.7, [mix(stage.palette.glow, '#FFFFFF', 0.5), '#00000000'], 0.5));
    }
  }

  // the fuller the band, the more fireflies drift over the night stage
  if (!s.reduceMotion && (stage.id === 'pond' || stage.id === 'neon' || stage.id === 'clouds')) {
    const n = Math.min(14, s.placed.length * 2);
    for (let i = 0; i < n; i++) {
      const born = Math.min(1, Math.max(0, (s.timeMs - (s.placed[Math.floor(i / 2)]?.since ?? 0) - 400) / 900));
      const fx = l.W * (0.08 + 0.84 * unit(i)) + Math.sin(s.timeMs / 1300 + i * 2.1) * 22;
      const fy = l.stageH * (0.22 + 0.42 * unit(i + 30)) + Math.cos(s.timeMs / 1700 + i) * 14;
      const tw = 0.5 + 0.5 * Math.sin(s.timeMs / 420 + i * 1.7), col = mix(LAYER_COLORS[(['drums', 'bass', 'melody', 'voice'] as const)[i % 4]!], '#FFFFFF', 0.5);
      const fa = qa(tw * born);
      c.drawCircle(fx, fy, 8, paint(sk, col, 0.16 * fa));
      c.drawCircle(fx, fy, 4.5, paint(sk, col, 0.34 * fa));
      c.drawCircle(fx, fy, 1.8, paint(sk, '#FFFFFF', fa));
    }
  }
  if (s.celebration?.song) { // the song wakes the world: the stage takes the mood of the secret that plays
    const cb = s.beat - s.celebration.startBeat, total = TUNING.celebrationBars * TUNING.beatsPerBar;
    drawSongMood(sk, c, l, s.celebration.song.mood, s.celebration.song.color, s.timeMs, s.beat, Math.min(1, Math.max(0, cb) / 2, Math.max(0, total - cb) / 2), s.reduceMotion);
    if (s.celebration.song.line) drawSongLine(sk, c, s.celebration.song.line, s.celebration.song.color, l.W * 0.16, l.stageH * 0.26, l.W * 0.68, l.stageH * 0.14, Math.min(1, Math.max(0, cb) / (total - 3)), Math.min(1, Math.max(0, total - cb) / 1.5), Math.max(3, l.size * 0.05), { symbol: s.celebration.song.symbol }); // the song draws its own line across the sky
  }
  if (s.celebration) drawCelebration(sk, c, s.celebration.celebrationId, l, stage.palette, s.timeMs, s.beat - s.celebration.startBeat, s.reduceMotion);

  // toy feel: when a singer lands the others cheer (a little hop, mouth open) one after another outward from the newcomer, and the landing spot shows a ring and sparkles
  let fresh: PlacedCreature | null = null;
  for (const q of s.placed) if (!fresh || q.since > fresh.since) fresh = q;
  const landT = fresh && !s.reduceMotion && s.placed.length > 1 ? s.timeMs - fresh.since - TUNING.hopMs : -1;
  if (fresh && landT >= 0 && landT < 900) {
    const f = l.spots[fresh.spot]!, fcr = byId[fresh.id], col = fcr ? mix(LAYER_COLORS[fcr.layer], '#FFFFFF', 0.4) : '#FFFFFF';
    drawFloorRing(sk, c, f.x, f.y, l.size * 0.95, landT / 700, col);
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2 + 0.4, e = Math.min(1, landT / 800);
      sparkle(sk, c, f.x + Math.cos(a0) * l.size * (0.4 + 0.55 * e), f.y - l.size * 0.45 + Math.sin(a0) * l.size * 0.45 * e - 18 * e, l.size * 0.07 * (1 - e), col, 1 - e);
    }
  }

  // creatures on stage, back row first (higher on screen = further back)
  const order = [...s.placed].sort((a, b) => l.spots[a.spot]!.y - l.spots[b.spot]!.y);
  for (const pl of order) {
    const cr = byId[pl.id];
    if (!cr) continue;
    const to = l.spots[pl.spot]!;
    const age = s.timeMs - pl.since;
    const dragged = s.drags.some((d) => d.id === pl.id);
    if (dragged) continue;
    let pos = { x: to.x, y: to.y, sx: 1, sy: 1 };
    if (age < TUNING.hopMs && !s.reduceMotion) pos = hop(pl.from, to, age / TUNING.hopMs, l.size * 0.5);
    else if (age < TUNING.hopMs) pos = { x: to.x, y: to.y, sx: 1, sy: 1 };
    const dance = danceIds.includes(pl.id) && s.celebration ? danceOffset(s.celebration.celebrationId, danceIds.indexOf(pl.id), s.beat - s.celebration.startBeat, l.size, s.reduceMotion) : { dx: 0, dy: 0, tilt: 0 };
    const pose = poseFor(cr, s, { lift: dance.dy, tilt: dance.tilt }, age >= TUNING.hopMs);
    pose.sx *= pos.sx; pose.sy *= pos.sy;
    if (fresh && landT >= 0 && pl !== fresh && s.muted[pl.id] !== true) {
      const ck = (landT - 80 * Math.abs(pl.spot - fresh.spot)) / 540; // outward from the newcomer
      if (ck > 0 && ck < 1) { pose.lift += Math.sin(ck * Math.PI) * l.size * 0.1; pose.mouth = Math.max(pose.mouth, 0.7 * Math.sin(ck * Math.PI)); }
    }
    drawCreature(sk, c, cr, pos.x + dance.dx, pos.y, l.size, pose);
    // state badges: muted = speaker with a slash, solo = star
    const isMuted = s.muted[pl.id] === true, isSolo = s.solo === pl.id;
    if (isMuted || isSolo) {
      const bx = pos.x + l.size * 0.36, by = pos.y - bodyDims(cr.shape.body).h * l.size - l.size * 0.02, r = Math.max(l.size * 0.18, 13); // big enough to read at a glance
      c.drawCircle(bx, by, r, paint(sk, isSolo ? '#FFC857' : '#1B1340', 0.95));
      c.drawCircle(bx, by, r, paint(sk, '#FFFFFF', 0.9, STROKE, 2));
      if (isMuted) {
        const q = sk.PathBuilder.Make();
        q.moveTo(bx - r * 0.55, by - r * 0.22); q.lineTo(bx - r * 0.2, by - r * 0.22); q.lineTo(bx + r * 0.2, by - r * 0.55); q.lineTo(bx + r * 0.2, by + r * 0.55); q.lineTo(bx - r * 0.2, by + r * 0.22); q.lineTo(bx - r * 0.55, by + r * 0.22); q.close();
        c.drawPath(q.build(), paint(sk, '#FFFFFF'));
        c.drawLine(bx - r * 0.6, by + r * 0.6, bx + r * 0.6, by - r * 0.6, paint(sk, '#FF6F91', 1, STROKE, 2.5));
      } else {
        const q = sk.PathBuilder.Make();
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.35 : r * 0.7; if (k === 0) q.moveTo(bx + Math.cos(a) * rr, by + Math.sin(a) * rr); else q.lineTo(bx + Math.cos(a) * rr, by + Math.sin(a) * rr); }
        q.close();
        c.drawPath(q.build(), paint(sk, '#7A4A00'));
      }
    }
  }

  if (!s.reduceMotion) drawFloatingNotes(sk, c, l, stage.creatures, s.placed, s.muted, s.solo, LAYER_COLORS, s.beat, stage.bpm);
  if (s.taps?.length) drawTaps(sk, c, s.taps, s.timeMs);
  if (s.celebration?.song) { drawSongBanner(sk, c, l, s.celebration.song.symbol, s.celebration.song.color, s.beat - s.celebration.startBeat); drawSongHatch(sk, c, l, s.celebration.song.symbol, s.celebration.song.color, s.beat - s.celebration.startBeat, TUNING.celebrationBars * TUNING.beatsPerBar, s.reduceMotion); }
  else if (s.celebration) drawComboBanner(sk, c, l, s.beat - s.celebration.startBeat);
  if (s.popup) drawVolumePopup(sk, c, s);
  if (s.reward && !s.celebration) drawRewardRing(sk, c, s);

  // tray (singer menu): slides down out of view on a swipe; a handle tab at the bottom edge brings it back
  const trayK = s.trayK ?? 1;
  const trayDy = (1 - trayK) * (l.tray.h + 6);
  c.save();
  c.translate(0, trayDy);
  if (s.trayStrip) {
    drawTrayPanel(sk, c, s);
    c.save();
    c.clipRect(rect(0, l.tray.y + 2, l.W, l.tray.h), 1, true);
    c.translate(-s.scrollX, l.tray.y);
    c.scale(1 / (s.trayStripRatio ?? 1), 1 / (s.trayStripRatio ?? 1));
    c.drawImage(s.trayStrip, 0, 0);
    c.restore();
    // the row can scroll: dark fades at the edges that still hide singers
    const fadeC = mix(stage.palette.sky, '#000000', 0.55);
    if (s.scrollX > 4) c.drawRect(rect(0, l.tray.y + 2, 40, l.tray.h), gradientPaint(sk, 0, 0, 40, 0, [fadeC, '#00000000'], 0.95));
    if (s.scrollX < l.scrollMax - 4) c.drawRect(rect(l.W - 40, l.tray.y + 2, 40, l.tray.h), gradientPaint(sk, l.W - 40, 0, l.W, 0, ['#00000000', fadeC], 0.95));
  } else if (s.trayImage) drawRaster(c, s.trayImage, s.pixelRatio ?? 1); else if (s.trayPicture) c.drawPicture(s.trayPicture); else drawTray(sk, c, s);
  if (s.lesson) drawLessonVeil(sk, c, s);
  c.restore(); // end of the sliding tray
  if (trayK < 0.98) {
    const hy = l.H - 34 * (1 - trayK);
    c.drawRRect(sk.RRectXY(rect(l.W / 2 - 42, hy, 84, 40), 14, 14), paint(sk, '#1B1340', 0.95));
    c.drawRRect(sk.RRectXY(rect(l.W / 2 - 42, hy, 84, 40), 14, 14), paint(sk, '#FFFFFF', 0.5, STROKE, 2));
    const q = sk.PathBuilder.Make();
    q.moveTo(l.W / 2 - 12, hy + 20); q.lineTo(l.W / 2, hy + 10); q.lineTo(l.W / 2 + 12, hy + 20);
    c.drawPath(q.build(), paint(sk, '#FFFFFF', 1, STROKE, 3.2));
  }

  // creatures returning to the tray
  for (const r of s.returning) {
    const cr = byId[r.id];
    if (!cr) continue;
    const i = stage.creatures.indexOf(cr);
    const to = { x: l.slotPos[i]!.x - s.scrollX, y: l.tray.y + l.tray.h - l.lift - 10 + trayDy };
    const q = hop(r.from, to, (s.timeMs - r.since) / TUNING.hopMs, l.size * 0.4);
    drawCreature(sk, c, cr, q.x, q.y, l.size * (1 - 0.25 * Math.min(1, (s.timeMs - r.since) / TUNING.hopMs)), { ...IDLE_POSE, ...{} });
  }

  // creatures being dragged, on top
  for (const d of s.drags) {
    const cr = byId[d.id];
    if (!cr) continue;
    const { h } = bodyDims(cr.shape.body);
    drawCreature(sk, c, cr, d.x, d.y + l.size * h * 0.5, l.size * TUNING.dragLift, { ...IDLE_POSE, mouth: 0.4, tilt: 0.06 });
  }

  if (s.lesson) drawLessonCounter(sk, c, s);
  if (s.screen?.kind === 'map') { drawLevelMapScreen(sk, c, l.W, l.H, s.timeMs, s.screen, stage.creatures[0], stage.id === 'pond' ? undefined : stage.palette); if (s.screen.critters) drawSongCritters(sk, c, l.W, l.H, s.timeMs, s.screen.critters, s.screen.since, s.reduceMotion); return; }
  if (s.screen?.kind === 'done') { drawDoneScreen(sk, c, l.W, l.H, s.timeMs, s.screen, stage.creatures); return; }
  if (s.screen?.kind === 'intro') drawIntroScreen(sk, c, l, s.timeMs, s.screen);
  if (s.hint && s.drags.length === 0) drawHintHand(sk, c, s, byId);
  if (s.coach && s.drags.length === 0 && (!s.popup || s.coach.kind === 'slide' || s.coach.kind === 'solo')) drawCoachHand(sk, c, s, s.coach, byId);
}
