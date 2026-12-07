// The stage, drawn by the app's own drawing code (src/ui/draw/scene.ts) through CanvasKit, so the web demo looks exactly like the app.
import { drawBackdrop, drawScene, drawTrayStrip, type SceneInput } from '../src/ui/draw/scene';
import type { Skia2 } from './skiaBoot';

type Img = { dispose?: () => void } | null;

export class StageView {
  private surface: any = null;
  private raw: any = null;
  private stripSf: { sf: any; w: number; h: number } | null = null;
  private offscreen: { sf: any; w: number; h: number } | null = null;
  private dpr = 1;
  private backdrop: { key: string; pic: any; img: Img } | null = null;
  private tray: { key: string; strip: Img; r: number } | null = null;

  constructor(private s: Skia2, private el: HTMLCanvasElement) {}

  /** (Re)creates the GPU/CPU surface for a new size. */
  resize(W: number, H: number, dpr: number) {
    this.dpr = dpr;
    this.el.width = Math.round(W * dpr); this.el.height = Math.round(H * dpr);
    this.release();
    const ck = this.s.ck;
    this.surface = (/[?&]sw=1/.test(location.search) ? null : ck.MakeWebGLCanvasSurface(this.el)) ?? ck.MakeSWCanvasSurface(this.el);
    this.raw = this.surface?.getCanvas() ?? null;
  }

  private release() {
    try { this.surface?.delete?.(); } catch { /* already gone */ }
    this.surface = null; this.raw = null;
    this.backdrop = null; this.tray = null;
  }

  /** The static layers are drawn once per change into a picture/raster, like the app does, and only the moving parts are redrawn each frame. */
  draw(input: SceneInput, W: number, H: number) {
    if (!this.raw) return;
    const { sk } = this.s;
    const layout = input.layout, stage = input.stage;
    const ratio = Math.min(2, this.dpr);
    const raster = (pic: any): Img => {
      // one offscreen surface for all rasters: every MakeOffscreen opens another WebGL context that is never freed ("too many active WebGL contexts" blanks the screen after a while)
      const w = Math.ceil(W * ratio), h = Math.ceil(H * ratio);
      if (!this.offscreen || this.offscreen.w !== w || this.offscreen.h !== h) {
        try { this.offscreen?.sf?.delete?.(); } catch { /* gone */ }
        const made = sk.Surface.MakeOffscreen(w, h);
        this.offscreen = made ? { sf: made, w, h } : null;
      }
      const sf = this.offscreen?.sf;
      if (!sf) return null;
      const cv = sf.getCanvas(); cv.clear(this.s.ck.Color4f(0, 0, 0, 0)); cv.save(); cv.scale(ratio, ratio); cv.drawPicture(pic); cv.restore(); sf.flush();
      try { this.s.ck.setCurrentContext((sf as any)._context); } catch { /* single context */ }
      return sf.makeImageSnapshot() as unknown as Img;
    };
    const bucket = stage.id === 'neon' ? Math.floor(input.timeMs / 1800) : 0;
    const bKey = `${stage.id}|${layout.W}|${layout.H}|${layout.size}|${layout.stageH}|${bucket}`;
    if (!this.backdrop || this.backdrop.key !== bKey) {
      const rec = sk.PictureRecorder();
      const cv = rec.beginRecording({ x: 0, y: 0, width: W, height: H });
      drawBackdrop(sk, cv, stage, layout, bucket);
      const pic = rec.finishRecordingAsPicture();
      const img: Img = null; // the cached picture is replayed (a raster of it came out empty in the browser)
      try { this.backdrop?.img?.dispose?.(); } catch { /* ok */ }
      this.backdrop = { key: bKey, pic, img };
    }
    const tKey = `${stage.id}|${layout.W}|${layout.H}|${layout.tray.y}|${layout.tray.h}|${layout.slot}|${layout.u}|${layout.trayContentW}|${layout.slotPos[0]!.x}|${input.placed.map((q) => q.id).join(',')}|${input.drags.map((d) => d.id).join(',')}`;
    if (!this.tray || this.tray.key !== tKey) {
      const strip = this.makeStrip(input);
      try { this.tray?.strip?.dispose?.(); } catch { /* ok */ }
      this.tray = { key: tKey, strip: strip.img, r: strip.r };
    }
    const full: SceneInput = { ...input, backdrop: this.backdrop.pic, backdropImage: this.backdrop.img as never, trayStrip: this.tray.strip as never, trayStripRatio: this.tray.r, pixelRatio: ratio };
    const rec = sk.PictureRecorder();
    const cv = rec.beginRecording({ x: 0, y: 0, width: W, height: H });
    drawScene(sk, cv, full);
    const pic = rec.finishRecordingAsPicture();
    this.raw.clear(this.s.ck.Color4f(0, 0, 0, 0));
    this.raw.save();
    this.raw.scale(this.dpr, this.dpr);
    this.raw.drawPicture((pic as any).ref ?? pic);
    this.raw.restore();
    this.surface.flush();
    try { (pic as any).dispose?.(); } catch { /* ok */ }
  }

  private makeStrip(input: SceneInput): { img: Img; r: number } {
    const { sk } = this.s;
    const layout = input.layout;
    const last = layout.slotPos[layout.slotPos.length - 1]!;
    const stripW = Math.max(layout.W, last.x + layout.slot), stripH = layout.tray.h + 6;
    const r = Math.min(this.dpr, 3800 / stripW);
    const w0 = Math.ceil(stripW * r), h0 = Math.ceil(stripH * r);
    if (!this.stripSf || this.stripSf.w < w0 || this.stripSf.h < h0) { // grow only: a new surface is a new GPU context // one surface reused (each MakeOffscreen opens a WebGL context that is never freed)
      try { this.stripSf?.sf?.delete?.(); } catch { /* gone */ }
      const gw = Math.max(w0, this.stripSf?.w ?? 0), gh = Math.max(h0, this.stripSf?.h ?? 0), made = sk.Surface.MakeOffscreen(gw, gh);
      this.stripSf = made ? { sf: made, w: gw, h: gh } : null;
    }
    const sf = this.stripSf?.sf;
    if (!sf) return { img: null, r };
    const cv = sf.getCanvas();
    cv.clear(this.s.ck.Color4f(0, 0, 0, 0));
    cv.save();
    cv.scale(r, r);
    cv.translate(0, -layout.tray.y);
    drawTrayStrip(sk, cv, { ...input, scrollX: 0 });
    cv.restore();
    sf.flush();
    try { this.s.ck.setCurrentContext((sf as any)._context); } catch { /* single context */ } // the snapshot works on the current GPU context, and the stage canvas has its own
    const snap = sf.makeImageSnapshot();
    // Re-create it from its pixels: an image taken from a software surface is not drawable in the page's WebGL context otherwise.
    const w = w0, h = h0; // the surface may be bigger than this strip: read only the strip's corner
    const px = snap.readPixels(0, 0, { width: w, height: h, alphaType: 2, colorType: 4 } as never);
    const img = px ? sk.Image.MakeImage({ width: w, height: h, alphaType: 2, colorType: 4 } as never, sk.Data.fromBytes(px as Uint8Array), w * 4) : snap;
    if (img !== snap) { try { (snap as any).delete?.(); } catch { /* ok */ } }
    return { img: img as unknown as Img, r };
  }
}
