import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import { Easing, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getEngine } from '../audio';
import { STAGES, FREE_STAGE_IDS } from '../content';
import { t, type StringKey } from '../i18n';
import { useLang } from '../i18n/useLang';
import { useProgress } from '../app/progress';
import { drawHomeBackdrop } from '../ui/draw/home';
import { HERO_NOTES, HERO_PICKS } from '../ui/draw/hero';
import { globeSpot, type GlobeWorld } from '../ui/draw/globes';
import { drawBackdrop } from '../ui/draw/scene';
import { computeLayout } from '../core/layout';
import { GlobesCanvas } from '../ui/GlobesCanvas';
import { HomeTitle, TITLE_SIDE } from '../ui/HomeTitle';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { HOME_ART } from '../ui/homeArt';
import { COLORS } from '../ui/theme';
import { useReduceMotion } from '../ui/useReduceMotion';
import { hapticLight } from '../ui/haptics';

export function StageSelectScreen({ onPick, onLocked, onSettings, onSongs, onHelp }: { onPick: (id: string) => void; onLocked: (id: string) => void; onSettings: () => void; onSongs: () => void; onHelp: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { rtl } = useLang();
  const { progress } = useProgress();
  const still = useReduceMotion();
  const topBarH = insets.top + 6 + 84;
  const [sel, setSel] = useState(0); // the world in the middle globe
  const stage = STAGES[sel]!;
  const lockedSel = !FREE_STAGE_IDS.includes(stage.id) && !progress.unlocked;
  const foundSel = stage.combos.filter((c) => progress.discoveredCombos.includes(c.id)).length;
  const total = stage.combos.length;
  const row = rtl ? 'row-reverse' : 'row';
  const dir = rtl ? -1 : 1; // the first world stands at the start side, the next ones go on from there
  const pos = useSharedValue(0); // the (fractional) index of the globe in the middle: the row rolls when it changes
  const playSize = Math.max(56, Math.min(80, height * 0.17));
  const R = Math.max(40, Math.min((height - topBarH - 20 - playSize - 74) / 2, width * 0.15, 130));
  const globeRow = useMemo(() => ({ cx: (width + insets.left - insets.right) / 2, cy: topBarH + 12 + R, R }), [width, insets.left, insets.right, topBarH, R]);
  const worlds = useMemo<GlobeWorld[]>(() => {
    const lay = computeLayout(800, 360); // each world's own stage backdrop, drawn once at a typical landscape size
    return STAGES.map((st) => {
      const rec = Skia.PictureRecorder();
      drawBackdrop(Skia, rec.beginRecording(Skia.XYWHRect(0, 0, lay.W, lay.stageH)), st, lay, 0);
      return { id: st.id, glow: st.palette.glow, creatures: HERO_PICKS.slice(0, 3).map((i) => st.creatures[i]!), locked: !FREE_STAGE_IDS.includes(st.id) && !progress.unlocked, backdrop: rec.finishRecordingAsPicture(), stageW: lay.W, stageH: lay.stageH };
    });
  }, [progress.unlocked]);
  const select = (n: number) => {
    const to = Math.max(0, Math.min(STAGES.length - 1, n));
    if (to === sel) { // a swipe past the first or last world: the row nudges toward the swipe and settles back, so it does not look broken
      if (n !== sel && !still) { hapticLight(); pos.value = withSequence(withTiming(sel + (n < sel ? -0.22 : 0.22), { duration: 130, easing: Easing.out(Easing.quad) }), withTiming(sel, { duration: 260, easing: Easing.out(Easing.cubic) })); }
      return;
    }
    hapticLight(); getEngine().playSfx('pop', HERO_NOTES[to % HERO_NOTES.length]!);
    setSel(to);
    pos.value = withTiming(to, { duration: 420, easing: Easing.out(Easing.cubic) });
  };
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchEnd = (x: number, y: number) => {
    const s0 = touch.current; touch.current = null; if (!s0) return;
    const dx = x - s0.x, dy = y - s0.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 70) { select(sel + (dx < 0 ? dir : -dir)); return; } // a swipe: the next world slides in from the side it points to
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14) { // a tap on a globe brings it to the middle
      for (let i = 0; i < STAGES.length; i++) { const g = globeSpot(globeRow, i, sel, dir); if (Math.hypot(x - g.x, y - g.y) <= g.r) { select(i); return; } }
    }
  };
  const ring = useMemo(() => {
    const box = playSize + 24, r = playSize / 2 + 8, rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, box, box));
    const seg = 360 / total, gap = Math.min(10, seg * 0.3);
    for (let i = 0; i < total; i++) {
      const oval = Skia.XYWHRect(box / 2 - r, box / 2 - r, 2 * r, 2 * r);
      const paint = Skia.Paint(); paint.setStyle(1); paint.setStrokeWidth(5); paint.setStrokeCap(1); paint.setAntiAlias(true);
      paint.setColor(Skia.Color(i < foundSel ? '#FFD84D' : 'rgba(255,255,255,0.25)'));
      cv.drawArc(oval, -90 + i * seg + gap / 2, seg - gap, false, paint);
    }
    return rec.finishRecordingAsPicture();
  }, [playSize, total, foundSel]);
  const backdrop = useMemo(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
    drawHomeBackdrop(Skia, canvas, width, height);
    return rec.finishRecordingAsPicture();
  }, [width, height]);
  // New players are pointed at the free world; once anything was played the hint disappears.
  const firstVisit = !progress.firstDropDone && progress.discoveredCombos.length === 0 && progress.songs.length === 0;
  const pulse = useSharedValue(0);
  useEffect(() => {
    // Decode the sounds now so the first touch answers at once; an idle audio context is suspended again.
    const engine = getEngine();
    void engine.init().then(async () => {
      engine.setVolume(progress.settings.musicVolume);
      if (engine.state === 'idle') engine.stop();
      // The free world is where a new player goes first: decode its loops now, while they look at the home screen (resolves once its bed is ready, the rest follows).
      const first = STAGES.find((st) => FREE_STAGE_IDS.includes(st.id));
      if (first && engine.state === 'idle') await engine.loadStage(first, { background: true });
    }).catch(() => undefined);
  }, []);
  return (
    <View style={styles.root}
      onTouchStart={(e) => { touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; }}
      onTouchEnd={(e) => onTouchEnd(e.nativeEvent.pageX, e.nativeEvent.pageY)}>{/* the globes: a tap brings one to the middle, a swipe rolls the row */}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Picture picture={backdrop} /></Canvas>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={HOME_ART.planetRing} style={{ position: 'absolute', left: width * 0.8, top: height * 0.2, width: 78, height: 45, opacity: 0.9 }} resizeMode="contain" />
        <Image source={HOME_ART.planetB} style={{ position: 'absolute', left: width * 0.07, top: height * 0.3, width: 34, height: 33, opacity: 0.85 }} resizeMode="contain" />
        <Image source={HOME_ART.comet} style={{ position: 'absolute', left: width * 0.28, top: height * 0.04, width: 64, height: 36, opacity: 0.85 }} resizeMode="contain" />
        <Image source={HOME_ART.starB} style={{ position: 'absolute', left: width * 0.2, top: height * 0.13, width: 20, height: 19 }} resizeMode="contain" />
        <Image source={HOME_ART.starC} style={{ position: 'absolute', left: width * 0.9, top: height * 0.08, width: 18, height: 17 }} resizeMode="contain" />
      </View>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobesCanvas worlds={worlds} row={globeRow} pos={pos} dir={dir} width={width} height={height} still={still} />
      </View>
      {STAGES.map((st, i) => {
        if (i === sel) return null;
        const g = globeSpot(globeRow, i, sel, dir); // a touch target on every globe (a mouse and a screen reader reach them too)
        return <Pressable key={st.id} accessibilityRole="button" accessibilityLabel={`${t(st.nameKey as StringKey)}${worlds[i]!.locked ? ', ' + t('select.locked') : ''}`} onPress={() => select(i)} style={{ position: 'absolute', left: g.x - g.r, top: g.y - g.r, width: g.r * 2, height: g.r * 2, borderRadius: g.r }} />;
      })}
      <View style={[styles.titleWrap, { top: insets.top + 6, left: insets.left + TITLE_SIDE, right: insets.right + TITLE_SIDE }]} pointerEvents="none">
        <HomeTitle title={t('app.name')} subtitle={t('app.subtitle')} pulse={pulse} />
      </View>
      <View style={[styles.top, { top: insets.top + 6, left: insets.left + 10, right: insets.right + 10, flexDirection: row }]}>
        <IconButton icon="note" art={HOME_ART.btnNote} size={60} label={t('a11y.songs')} caption={t('ui.songs')} onPress={onSongs} />
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: row, gap: 10 }}>
          <IconButton icon="help" art={HOME_ART.btnHelp} size={60} label={t('a11y.help')} caption={t('ui.help')} onPress={onHelp} badge={!progress.helpSeen} />
          <IconButton icon="gear" art={HOME_ART.btnGear} size={60} label={t('a11y.settings')} caption={t('ui.settings')} onPress={onSettings} />
        </View>
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: insets.left, right: insets.right, top: globeRow.cy + R + 6, alignItems: 'center' }}>
        <View style={{ width: playSize + 24, height: playSize + 24, alignItems: 'center', justifyContent: 'center' }}>
          {/* the secrets found in this world: one gold segment of the ring for each */}
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Picture picture={ring} /></Canvas>
          <Pressable accessibilityRole="button" accessibilityLabel={`${t(stage.nameKey as StringKey)}${lockedSel ? ', ' + t('select.locked') : ''}. ${t('a11y.play')}`} accessibilityHint={lockedSel ? undefined : t('select.found', { n: foundSel, m: stage.combos.length })}
            onPress={() => { hapticLight(); if (lockedSel) onLocked(stage.id); else onPick(stage.id); }}
            style={({ pressed }) => [{ width: playSize, height: playSize, borderRadius: playSize / 2, backgroundColor: COLORS.ok, borderWidth: 4, borderColor: firstVisit && sel === 0 ? COLORS.glow : 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
            <Icon name={lockedSel ? 'note' : 'play'} size={playSize * 0.5} color="#0F3D33" />
            {lockedSel && <View style={styles.playLock}><Icon name="lock" size={16} color="#FFE8A3" /></View>}
          </Pressable>
        </View>
        <Text style={styles.worldName} numberOfLines={1}>{t(stage.nameKey as StringKey)}</Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.sky, justifyContent: 'center' },
  top: { position: 'absolute', alignItems: 'flex-start', zIndex: 2 },
  titleWrap: { position: 'absolute', alignItems: 'center' },
  worldName: { color: '#fff', fontSize: 20, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  playLock: { position: 'absolute', right: 2, bottom: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(27,19,64,0.95)', alignItems: 'center', justifyContent: 'center' },
  pageDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.35)' },
  pageDotOn: { width: 26, backgroundColor: COLORS.glow },
  arrow: { position: 'absolute', top: '46%', width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(27,19,64,0.6)', alignItems: 'center', justifyContent: 'center' },
  name: { color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 3 },
  pill: { position: 'absolute', justifyContent: 'center' },
  count: { backgroundColor: 'rgba(27,19,64,0.85)' },
  emblem: { position: 'absolute', top: 10, left: 10, width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(27,19,64,0.92)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
  lock: { position: 'absolute', top: 8, right: 8, width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(27,19,64,0.8)', alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', top: -6, left: -6, borderWidth: 3, borderColor: COLORS.glow },
  listen: { position: 'absolute', right: 10, bottom: 10, backgroundColor: COLORS.ok, alignItems: 'center', justifyContent: 'center' }, // a locked world can be listened to first
  finger: { position: 'absolute', alignSelf: 'center', width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.94)', borderWidth: 4, borderColor: '#FFC857' },
  dot: { width: 14, height: 14, borderRadius: 7 },
  dotOn: { backgroundColor: COLORS.glow },
  dotOff: { backgroundColor: 'rgba(255,255,255,0.18)' },
});
