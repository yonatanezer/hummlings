import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getEngine } from '../audio';
import { STAGES, FREE_STAGE_IDS } from '../content';
import { t, type StringKey } from '../i18n';
import { useLang } from '../i18n/useLang';
import { useProgress } from '../app/progress';
import { drawHomeBackdrop } from '../ui/draw/home';
import { HERO_NOTES, heroGeometry, heroHitTest, paddedGeo, type HeroHit } from '../ui/draw/hero';
import { HeroCanvas } from '../ui/HeroCanvas';
import { HomeTitle, TITLE_SIDE } from '../ui/HomeTitle';
import { Icon } from '../ui/Icon';
import { WorldIcon } from '../ui/WorldIcon';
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
  const geo = useMemo(() => heroGeometry(width, height, topBarH, insets.left, insets.right), [width, height, topBarH, insets.left, insets.right]);
  // The hill runs on under the world cards, so there is no seam where the singers' zone ends.
  const padded = useMemo(() => paddedGeo(geo, height - geo.top), [geo, height]);
  const [sel, setSel] = useState(0); // the world on show: the whole screen is that world
  const stage = STAGES[sel]!;
  const lockedSel = !FREE_STAGE_IDS.includes(stage.id) && !progress.unlocked;
  const foundSel = stage.combos.filter((c) => progress.discoveredCombos.includes(c.id)).length;
  const row = rtl ? 'row-reverse' : 'row';
  const fade = useSharedValue(1); // the scene eases in when the world changes
  const go = (d: number) => { const n = Math.max(0, Math.min(STAGES.length - 1, sel + d)); if (n === sel) return; hapticLight(); setSel(n); fade.value = 0; fade.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }); };
  const fadeStyle = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * fade.value, transform: [{ translateY: (1 - fade.value) * 10 }] }));
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const playSize = Math.max(64, Math.min(96, height * 0.2));
  const total = stage.combos.length;
  /** The neighbouring worlds are round planets that stand just past the horizon: their edge peeks over the screen's side, in their own colours (the next one bigger, on the side the swipe goes). */
  const peek = useMemo(() => {
    const rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
    const limb = (st: (typeof STAGES)[number], atRight: boolean, k: number) => {
      const R = height * 0.56 * k, peekW = width * 0.13 * k, cy = height * 0.62 + R + (1 - k) * height * 0.12;
      const cx = atRight ? width + R - peekW : peekW - R;
      const fill = Skia.Paint(); fill.setAntiAlias(true);
      fill.setShader(Skia.Shader.MakeLinearGradient({ x: cx, y: cy - R }, { x: cx, y: cy + R * 0.4 }, [Skia.Color(st.palette.glow), Skia.Color(st.palette.floor)], null, 0));
      fill.setAlphaf(0.95);
      cv.drawCircle(cx, cy, R, fill);
      const rim = Skia.Paint(); rim.setAntiAlias(true); rim.setStyle(1); rim.setStrokeWidth(4); rim.setColor(Skia.Color('rgba(255,255,255,0.55)'));
      cv.drawCircle(cx, cy, R, rim);
    };
    const nextAtRight = !rtl;
    const nx = STAGES[sel + 1], pv = STAGES[sel - 1];
    if (pv) limb(pv, !nextAtRight, 0.75);
    if (nx) limb(nx, nextAtRight, 1);
    return rec.finishRecordingAsPicture();
  }, [width, height, sel, rtl]);
  const ring = useMemo(() => {
    const box = playSize + 28, r = playSize / 2 + 10, rec = Skia.PictureRecorder(), cv = rec.beginRecording(Skia.XYWHRect(0, 0, box, box));
    const seg = 360 / total, gap = Math.min(10, seg * 0.3);
    for (let i = 0; i < total; i++) {
      const oval = Skia.XYWHRect(box / 2 - r, box / 2 - r, 2 * r, 2 * r);
      const paint = Skia.Paint(); paint.setStyle(1); paint.setStrokeWidth(6); paint.setStrokeCap(1); paint.setAntiAlias(true);
      paint.setColor(Skia.Color(i < foundSel ? '#FFD84D' : 'rgba(255,255,255,0.25)'));
      cv.drawArc(oval, -90 + i * seg + gap / 2, seg - gap, false, paint);
    }
    return rec.finishRecordingAsPicture();
  }, [playSize, total, foundSel]);
  const backdrop = useMemo(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
    drawHomeBackdrop(Skia, canvas, width, height, sel === 0 ? undefined : stage.palette);
    return rec.finishRecordingAsPicture();
  }, [width, height, sel]);
  // New players are pointed at the free world; once anything was played the hint disappears.
  const firstVisit = !progress.firstDropDone && progress.discoveredCombos.length === 0 && progress.songs.length === 0;

  // The singers: touch one (or slide over several) and it hops and sings its note; the wordmark swells with every note.
  const clock = useSharedValue(0);
  const hits = useSharedValue<HeroHit[]>([]);
  const introStart = useSharedValue(-1);
  const pulse = useSharedValue(0);
  const hitsRef = useRef<HeroHit[]>([]);
  const lastIdx = useRef(-1);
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
  const sing = (x: number, y: number) => {
    const i = heroHitTest(geo, x, y);
    if (i < 0) { lastIdx.current = -1; return; }
    if (i === lastIdx.current) return;
    lastIdx.current = i;
    hapticLight();
    const now = clock.value;
    hitsRef.current = [...hitsRef.current.filter((h) => now - h.t < 1100), { i, t: now }];
    hits.value = hitsRef.current;
    getEngine().playSfx('pop', HERO_NOTES[i]!);
    pulse.value = withSequence(withTiming(1, { duration: 80 }), withTiming(0, { duration: 280 }));
  };
  return (
    <View style={styles.root}
      onTouchStart={(e) => { swipe.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; }}
      onTouchEnd={(e) => { const s0 = swipe.current; swipe.current = null; if (!s0) return; const dx = e.nativeEvent.pageX - s0.x, dy = e.nativeEvent.pageY - s0.y; if (Math.abs(dx) > 70 && Math.abs(dy) < 60) go(dx < 0 ? 1 : -1); }}>{/* a swipe anywhere changes the world; the arrows and dots are for fingers that do not swipe */}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Picture picture={backdrop} /></Canvas>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={HOME_ART.planetRing} style={{ position: 'absolute', left: width * 0.8, top: height * 0.2, width: 78, height: 45, opacity: 0.9 }} resizeMode="contain" />
        <Image source={HOME_ART.planetB} style={{ position: 'absolute', left: width * 0.07, top: height * 0.3, width: 34, height: 33, opacity: 0.85 }} resizeMode="contain" />
        <Image source={HOME_ART.planetC} style={{ position: 'absolute', left: width * 0.66, top: height * 0.07, width: 22, height: 21, opacity: 0.8 }} resizeMode="contain" />
        <Image source={HOME_ART.comet} style={{ position: 'absolute', left: width * 0.28, top: height * 0.04, width: 64, height: 36, opacity: 0.85 }} resizeMode="contain" />
        <Image source={HOME_ART.cloudA} style={{ position: 'absolute', left: width * 0.04, top: height * 0.43, width: 84, height: 44, opacity: 0.45 }} resizeMode="contain" />
        <Image source={HOME_ART.cloudB} style={{ position: 'absolute', left: width * 0.78, top: height * 0.42, width: 100, height: 45, opacity: 0.45 }} resizeMode="contain" />
        <Image source={HOME_ART.starB} style={{ position: 'absolute', left: width * 0.2, top: height * 0.13, width: 20, height: 19 }} resizeMode="contain" />
        <Image source={HOME_ART.starC} style={{ position: 'absolute', left: width * 0.9, top: height * 0.08, width: 18, height: 17 }} resizeMode="contain" />
        <Image source={HOME_ART.starA} style={{ position: 'absolute', left: width * 0.58, top: height * 0.25, width: 14, height: 13 }} resizeMode="contain" />
      </View>
      <View
        style={{ position: 'absolute', top: geo.top, left: 0, width, height: geo.height }}
        onTouchStart={(e) => sing(e.nativeEvent.locationX, e.nativeEvent.locationY)}
        onTouchMove={(e) => sing(e.nativeEvent.locationX, e.nativeEvent.locationY)}
        onTouchEnd={() => { lastIdx.current = -1; }}
        onTouchCancel={() => { lastIdx.current = -1; }}
        accessible={false}
      >
        <View style={{ position: 'absolute', top: -padded.pad, left: 0 }} pointerEvents="none">
          <HeroCanvas stage={stage} geo={padded.geo} width={width} hits={hits} introStart={introStart} still={still} clock={clock} />
        </View>
      </View>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Picture picture={peek} /></Canvas>
      {(['next', 'prev'] as const).map((w) => {
        const st = STAGES[sel + (w === 'next' ? 1 : -1)]; if (!st) return null;
        const atRight = w === 'next' ? !rtl : rtl, k = w === 'next' ? 1 : 0.75, size = 38 * k + 8;
        return <View key={w} pointerEvents="none" style={{ position: 'absolute', top: height * (0.74 + (1 - k) * 0.1), [atRight ? 'right' : 'left']: width * 0.065 * k - size / 2 + (atRight ? 0 : 0) }}><WorldIcon stageId={st.id} size={size} /></View>;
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
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, top: geo.top + geo.height + 6, alignItems: 'center', gap: 10 }, fadeStyle]}>
        <View style={{ flexDirection: row, alignItems: 'center', gap: 10 }} pointerEvents="none">
          <WorldIcon stageId={stage.id} size={34} />
          <Text style={styles.worldName} numberOfLines={1}>{t(stage.nameKey as StringKey)}</Text>
        </View>
        <View style={{ width: playSize + 28, height: playSize + 28, alignItems: 'center', justifyContent: 'center' }}>
          {/* the secrets found in this world: one gold segment of the ring for each */}
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none"><Picture picture={ring} /></Canvas>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t(stage.nameKey as StringKey)}${lockedSel ? ', ' + t('select.locked') : ''}. ${t('a11y.play')}`} accessibilityHint={lockedSel ? undefined : t('select.found', { n: foundSel, m: stage.combos.length })}
          onPress={() => { hapticLight(); if (lockedSel) onLocked(stage.id); else onPick(stage.id); }}
          style={({ pressed }) => [{ width: playSize, height: playSize, borderRadius: playSize / 2, backgroundColor: COLORS.ok, borderWidth: 4, borderColor: firstVisit && sel === 0 ? COLORS.glow : 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
          <Icon name={lockedSel ? 'note' : 'play'} size={playSize * 0.5} color="#0F3D33" />
          {lockedSel && <View style={styles.playLock}><Icon name="lock" size={16} color="#FFE8A3" /></View>}
        </Pressable>
        </View>
        <View style={{ flexDirection: row, gap: 8, alignItems: 'center' }} pointerEvents="none">
          {STAGES.map((st, i) => <View key={st.id} style={[styles.pageDot, i === sel && styles.pageDotOn]} />)}
        </View>
      </Animated.View>
      {sel > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t(STAGES[sel - 1]!.nameKey as StringKey)} onPress={() => go(-1)} hitSlop={10} style={[styles.arrow, { [rtl ? 'right' : 'left']: insets.left + 8 }]}><Icon name={rtl ? 'next' : 'back'} size={30} color="#FFFFFF" mirror={false} /></Pressable>}
      {sel < STAGES.length - 1 && <Pressable accessibilityRole="button" accessibilityLabel={t(STAGES[sel + 1]!.nameKey as StringKey)} onPress={() => go(1)} hitSlop={10} style={[styles.arrow, { [rtl ? 'left' : 'right']: insets.right + 8 }]}><Icon name={rtl ? 'back' : 'next'} size={30} color="#FFFFFF" mirror={false} /></Pressable>}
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
