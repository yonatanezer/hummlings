import { songIdentity, songLine, songProximity, songVariant } from '../core/songs';
import { secondsSince, track } from '../app/analytics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getEngine } from '../audio';
import { GestureTracker, flingStep, type GestureEvent, type World } from '../core/gestures';
import { computeLayout } from '../core/layout';
import { Session } from '../core/session';
import { popRate } from '../core/sfx';
import { randomBand } from '../core/surprise';
import { AccentContext } from '../ui/IconButton';
import { coachKind, pickSlot, pickSpot, pickTapSpot, type CoachCue } from '../core/coach';
import { audibleIds, emptyStage, nextFreeSpot, swapSpot } from '../core/stageState';
import { findIsSearch, findLit, findWrong, helpTier, kindOf, litDirection, litFirstSlot, selectLevel, starsByHelp, lessonFinishMs, LESSON_LAYERS, LESSON_LEVELS, LESSON_SCROLL_WAIT_MS, QUIET_BELOW, level5Cue, findIsFix, findIsInvite, findRetarget, findComboIndex, findGhostSpots, level5Missing, level5Plan, level5Step, slotScrollTarget, level4Cue, level4Step, level2Cue, level2Step, level3Cue, level3Step, levelBand, levelMapStates, levelMapStars, bestStars, worldStart, lessonCue, lessonLit, lessonPickable, lessonScrollTarget, lessonStep, lessonSteps, lessonTotalCoins, levelKey, type LessonFx, type LessonLevel } from '../core/lesson';
import { autoName, defaultNameNumber, warnBars, type Song } from '../core/timeline';
import { TUNING, barSec } from '../core/tuning';
import { exportSong, saveSongToDevice, type ExportResult } from '../app/exportSong';
import { LAYER_COLORS, type Layer, type Stage } from '../core/types';
import { t, type StringKey } from '../i18n';
import { useLang } from '../i18n/useLang';
import { useProgress } from '../app/progress';
import { StageHud } from '../ui/StageHud';
import { recallBand, rememberBand } from '../app/bandMemory';
import { ComboBook, GOAL_ICON } from './ComboBook';
import { LessonDone, LevelIntro } from '../ui/LessonDone';
import { LevelMap } from '../ui/LevelMap';
import { STAGES, FREE_STAGE_IDS } from '../content';
import type { GoalId } from '../core/goals';
import { Icon, type IconName } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { WorldIcon } from '../ui/WorldIcon';
import { useParentalGate } from '../ui/ParentalGate';
import { SceneCanvas, useSceneValues } from '../ui/SceneCanvas';
import { COLORS, MIN_TOUCH } from '../ui/theme';
import { hapticLight, hapticMedium, hapticSuccess, setHapticsEnabled } from '../ui/haptics';
import type { ReturningCreature } from '../ui/draw/scene';

interface Props {
  stage: Stage;
  onBack: () => void;
  onSwitch: (stageId: string) => void; // jump straight to another unlocked world
  onLocked: (stageId: string) => void; // a locked world: show its preview
  onSongs: () => void;
  onHelp: () => void;
  onPlay: (songId: string) => void;
  onDebug?: (s: string) => void;
}

/** A round arrow at the edge of the singer menu where more singers are hidden: it pulses, and a tap slides the menu. */
function TrayArrow({ side, y, offset, label, onPress }: { side: 'left' | 'right'; y: number; offset: number; label: string; onPress: () => void }) {
  const k = useSharedValue(0);
  useEffect(() => {
    k.value = withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0, { duration: 700 })), -1);
    return () => cancelAnimation(k);
  }, [k]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: (side === 'right' ? 1 : -1) * k.value * 6 }], opacity: 0.8 + k.value * 0.2 }));
  return (
    <Animated.View style={[{ position: 'absolute', top: y - 26, [side]: offset }, st]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress}
        style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(27,19,64,0.92)', borderWidth: 3, borderColor: '#FFE066', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={side === 'right' ? 'next' : 'back'} size={30} color="#FFE066" />
      </Pressable>
    </Animated.View>
  );
}

/** The coach's last step: a ring that pulses around the record button (for someone who cannot read the label). */
function RecordPulse({ on }: { on: boolean }) {
  const k = useSharedValue(0);
  useEffect(() => {
    if (on) k.value = withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0, { duration: 650 })), -1);
    else { cancelAnimation(k); k.value = 0; }
  }, [on, k]);
  const st = useAnimatedStyle(() => ({ opacity: on ? 0.35 + k.value * 0.65 : 0, transform: [{ scale: 1 + k.value * 0.14 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -5, left: -5, width: 66, height: 66, borderRadius: 33, borderWidth: 4, borderColor: COLORS.rec }, st]} />;
}

export function StageScreen({ stage, onBack, onSwitch, onLocked, onSongs, onHelp, onPlay, onDebug }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { rtl } = useLang();
  const { progress, discover, addSong, update } = useProgress();
  const [sysReduce, setSysReduce] = useState(false);
  const reduceMotion = progress.settings.reduceMotion || sysReduce;
  const padX = Math.max(insets.left, insets.right) + 8;
  const layout = useMemo(() => computeLayout(width, height, undefined, padX, insets.top + 66, insets.bottom), [width, height, padX, insets.top, insets.bottom]);
  const sv = useSceneValues(stage, layout, reduceMotion);
  const engine = useMemo(() => getEngine(), []);
  const [session] = useState(() => new Session(stage, engine, {}, progress.discoveredCombos, progress.goals));
  const tracker = useRef(new GestureTracker()).current;
  const anim = useRef(new Map<string, { since: number; from: { x: number; y: number } }>()).current;
  const [ready, setReady] = useState(false);
  const trayOpen = useRef(true);
  const { ask, gate } = useParentalGate();
  const [paused, setPaused] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recBars, setRecBars] = useState(0);
  const [book, setBook] = useState(false);
  useEffect(() => { if (paused) setBook(false); }, [paused]); // the resume button must not sit on top of the combo book
  const [limitMsg, setLimitMsg] = useState(false);
  const [saved, setSaved] = useState<Song | null>(null);
  const [exportMsg, setExportMsg] = useState<ExportResult | null>(null);
  const [exporting, setExporting] = useState(false);
  const [rewardDots, setRewardDots] = useState<{ done: number; total: number } | null>(null);
  const [screenReader, setScreenReader] = useState(false);
  const [, force] = useState(0);
  const [toast, setToast] = useState<{ icons: IconName[]; text?: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [worlds, setWorlds] = useState(false);
  const [skippable, setSkippable] = useState(false);
  const [missionOn, setMissionOn] = useState(true);
  const missionKey = useRef('');
  const missionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const finishNow = useRef<(() => void) | null>(null);
  const skipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [edges, setEdges] = useState({ left: false, right: false }); // the singer menu has more singers hidden on this side
  const scrollAnim = useRef(0);
  const peeked = useRef(false);
  const autoDemo = useRef(false);
  const showToast = (v: { icons: IconName[]; text?: string }) => { setToast(v); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 2600); };
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [recordCue, setRecordCue] = useState(false); // the record button pulses (the coach's last step)
  const lastTouch = useRef(Date.now()); // the coach waits for a pause before it shows the next step
  // Level 1 of the world: the guided first lesson (core/lesson.ts). 'play' = running, 'done' = the success card is up, null = free play.
  const [lesson, setLesson] = useState<'map' | 'play' | 'done' | null>(() => worldStart(stage.id, progress.lessonsDone)); // 'map' = the level map is up
  const [level, setLevel] = useState<LessonLevel>(1); // which level runs: 1 = four groups, 2 = my band, 3 = volume
  const lessonRef = useRef(lesson);
  const hopFromRef = useRef(0); // the level map: the level the humling walks from
  const [run, setRun] = useState(0); // counts level starts (the banner of a level plays once per start)
  lessonRef.current = lesson;
  const levelRef = useRef(level);
  const visit = useRef({ t0: Date.now(), maxSingers: 0, combos: 0, levels: 0 }).current;
  useEffect(() => () => { track('stage_leave', { stage: stage.id, seconds: secondsSince(visit.t0), level: levelRef.current, singers_max: visit.maxSingers, combos: visit.combos, levels_done: visit.levels }); }, [stage.id, visit]);
  levelRef.current = level;
  const wokenRef = useRef(false);
  const silencedRef = useRef(false); // level 2: a singer was silenced at least once
  const raisedRef = useRef(false); // level 3: the volume was raised again once (lowering another singer later must not take the coin back)
  const quietRef = useRef(false); // level 3: a singer's volume went under the quiet line at least once
  const swapsRef = useRef(0); // level 4: how many times a singer on stage was replaced
  const comboFoundRef = useRef(false); // level 5: the secret combo's celebration began
  const wrongRef = useRef(0); // find levels with a free choice: singers tried that are not in the secret
  const helpRef = useRef({ tier: 0, max: 0, manual: 0, wrongBase: 0 }); // the help ladder: the tier now, the most that was used in this level, the help button's tier, wrong tries when the step began
  const publishRef = useRef<() => void>(() => {});
  const lessonMeta = useRef({ step: -1, prev: null as Layer | null, since: 0, sinceMs: Date.now(), fx: [] as LessonFx[] }).current;
  const [lessonDir, setLessonDir] = useState<-1 | 0 | 1>(0); // the lit group is out of sight on this side (an arrow points there)
  const finishTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const autoScrollAt = useRef(0);

  useEffect(() => { setHapticsEnabled(progress.settings.haptics); engine.setVolume(progress.settings.musicVolume); }, [engine, progress.settings.haptics, progress.settings.musicVolume]);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSysReduce);
    void AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader);
    const srSub = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSysReduce);
    return () => { sub.remove(); srSub.remove(); };
  }, []);

  const now = () => sv.timeMs.value;
  /** Hands the lesson's state (lit group, coins, flying coins) to the scene. */
  /** Where the running level stands: level 1 counts the groups that have a singer on stage, level 2 follows silence, wake, choose. */
  const lessonStepNow = useCallback((): number => {
    const lvl = kindOf(stage.id, levelRef.current), st = session.state;
    return lvl === 1 ? lessonStep(stage, st.spots) : lvl === 2 ? (() => { const k = level2Step(st.spots, st.muted, silencedRef.current, wokenRef.current); if (k >= 2) wokenRef.current = true; return k; })() : lvl === 3 ? (() => { const k = level3Step(st.spots, st.volume, st.solo, quietRef.current, raisedRef.current); if (k >= 2) raisedRef.current = true; return k; })() : lvl === 4 ? level4Step(swapsRef.current) : level5Step(stage, st.spots, comboFoundRef.current);
  }, [stage, session]);
  useEffect(() => { sv.foundSongs.value = stage.combos.map((cb, i) => (progress.discoveredCombos.includes(cb.id) ? i : -1)).filter((i) => i >= 0); }, [sv, stage, progress.discoveredCombos]);
  const variantRef = useRef(''); // "my song": the personal version that stood on stage at the last bar
  const lampsMeta = useRef({ key: '', since: 0 }).current;
  /** Find levels: the badge of the secret that is looked for and its "how close" lamps. */
  const songLamps = () => {
    findRetarget(stage, session.state.spots); // an invitation level follows the secret the child is closest to
    const song = songIdentity(stage, level5Plan(stage).comboId), lamps = songProximity(stage, findComboIndex(), session.state.spots);
    const key = lamps.join();
    if (key !== lampsMeta.key) { lampsMeta.key = key; lampsMeta.since = sv.timeMs.value; }
    return { song: { symbol: song.symbol, color: song.color }, lamps, lampsSince: lampsMeta.since };
  };
  const publishLesson = useCallback(() => {
    if (lessonRef.current !== 'play') { if (sv.lesson.value) sv.lesson.value = null; return; }
    const m = lessonMeta, t0 = sv.timeMs.value, lvl = kindOf(stage.id, levelRef.current), nSteps = lessonSteps(levelRef.current, stage.id);
    const step = lessonStepNow();
    if (step !== m.step) { m.prev = lvl === 1 && m.step >= 0 ? lessonLit(m.step) : null; m.step = step; m.since = t0; m.sinceMs = Date.now(); helpRef.current.manual = 0; helpRef.current.tier = 0; helpRef.current.wrongBase = wrongRef.current; }
    m.fx = m.fx.filter((f) => t0 - f.t0 < 1300);
    sv.lesson.value = lvl === 1
      ? { slots: LESSON_LAYERS.map((l) => LAYER_COLORS[l]), dim: false, lit: lessonLit(step), prev: m.prev, since: m.since, done: step, topY: insets.top + 38, fx: m.fx }
      : { slots: Array.from({ length: nSteps }, () => '#FFE066'), dim: lvl === 3 || (lvl === 2 && step < 2), lit: null, prev: null, since: m.since, done: step, topY: insets.top + 38, fx: m.fx, ...(lvl === 5 ? { litIds: findLit(stage, session.state.spots, helpRef.current.tier), ...songLamps() } : {}) };
  }, [sv, lessonMeta, insets.top, lessonStepNow, stage]);
  publishRef.current = publishLesson;
  const syncScene = useCallback(() => {
    const st = session.state;
    const l = layoutRef.current;
    sv.placed.value = st.spots.flatMap((id, spot) => {
      if (!id) return [];
      const a = anim.get(id);
      return [{ id, spot, since: a?.since ?? -1e6, from: a?.from ?? l.spots[spot]! }];
    });
    sv.muted.value = st.muted;
    sv.solo.value = st.solo;
    sv.volumes.value = st.volume;
    const pu = sv.popup.value;
    if (pu) sv.popup.value = st.spots[pu.spot] === pu.creatureId ? { ...pu, volume: st.volume[pu.creatureId] ?? 1, solo: st.solo === pu.creatureId } : null;
    onDebug?.(`${stage.id} on=${audibleIds(st).length}`);
    publishLesson();
    force((n) => n + 1);
  }, [session, sv, anim, onDebug, stage.id, publishLesson]);
  useEffect(() => { publishLesson(); }, [publishLesson, lesson, ready]);

  // Boot: audio engine, content, session
  useEffect(() => {
    let alive = true;
    session.countIn = !progressRef.current.firstDropDone;
    session.setEvents({
      onState: () => { visit.maxSingers = Math.max(visit.maxSingers, session.state.spots.filter(Boolean).length); syncScene(); },
      onCelebration: (id, bar) => {
        const combo = stage.combos.find((c) => c.id === id)!;
        { const song = songIdentity(stage, id); sv.celebration.value = { celebrationId: combo.celebrationId, creatureIds: combo.creatureIds as unknown as string[], startBeat: bar * TUNING.beatsPerBar, song: { symbol: song.symbol, color: song.color, mood: song.mood, line: songLine(stage.id, song.index) } }; }
        discover(id); track('combo_found', { stage: stage.id, combo: id, at_s: secondsSince(visit.t0) }); visit.combos++;
        showToast({ icons: ['combos'], text: t('combo.found') });
        hapticSuccess();
        engine.playSfx('combo');
        if (lessonRef.current === 'play' && kindOf(stage.id, levelRef.current) === 5) findRetarget(stage, session.state.spots);
        if (lessonRef.current === 'play' && kindOf(stage.id, levelRef.current) === 5 && id === level5Plan(stage).comboId) { // level 5: the secret combo was found
          const before = lessonStepNow();
          comboFoundRef.current = true;
          lessonLanded(before, Math.max(0, session.state.spots.findIndex(Boolean)));
        }
      },
      onGoal: (key) => { const inLevel = lessonRef.current === 'play' || lessonRef.current === 'done'; if (inLevel) { update((p) => (p.goals.includes(key) ? p : { ...p, goals: [...p.goals, key] })); return; } /* a level has its own cheer: no sticker banner on top of it */ engine.playSfx('goal'); const gid = key.split(':')[1] as GoalId; showToast({ icons: ['star', GOAL_ICON[gid] ?? 'star'], text: t(`goal.${gid}` as StringKey) }); sv.taps.value = [...sv.taps.value.filter((e) => sv.timeMs.value - e.t0 < 1400), ...[0.25, 0.5, 0.75].map((f) => ({ x: layoutRef.current.W * f, y: layoutRef.current.stageH * 0.3, t0: sv.timeMs.value, kind: 'drop' as const, color: '#FFE066' }))]; update((p) => (p.goals.includes(key) ? p : { ...p, goals: [...p.goals, key] })); },
      onCelebrationEnd: () => { sv.celebration.value = null; },
      onRecordingLimit: () => stopRecording(),
      onBar: (bar) => {
        if (session.recorder) setRecBars(bar - session.recorder.startBar + 1);
        // "my song": in free play, a found secret with one singer swapped for another of the same group, held for two bars, is kept as the child's own version
        const mine = lessonRef.current === null && !session.celebrating ? songVariant(stage, progressRef.current.discoveredCombos, session.state.spots) : null;
        const key = mine ? `${mine.comboId}|${mine.creatureId}` : '';
        if (mine && key === variantRef.current && progressRef.current.songVariants[mine.comboId] !== mine.creatureId) {
          update((p) => ({ ...p, songVariants: { ...p.songVariants, [mine.comboId]: mine.creatureId } }));
          track('song_variant', { stage: stage.id, combo: mine.comboId });
          engine.playSfx('goal'); hapticSuccess();
          showToast({ icons: ['combos', 'star'], text: t('song.mine') });
          const l = layoutRef.current, sp = Math.max(0, session.state.spots.indexOf(mine.creatureId));
          sv.taps.value = [...sv.taps.value.filter((e) => sv.timeMs.value - e.t0 < 1400), { x: l.spots[sp]!.x, y: l.spots[sp]!.y - l.size * 0.5, t0: sv.timeMs.value, kind: 'star' }];
        }
        variantRef.current = key;
      },
    });
    (async () => {
      await engine.init();
      await engine.loadStage(stage, { background: true });
      if (!alive) return;
      session.start();
      const before = lessonRef.current === 'play' ? undefined : recallBand(stage.id); // coming back from the guide, songs or settings: the band is still on stage (the first lesson always starts from an empty stage)
      if (before) {
        before.spots.forEach((id, spot) => { if (id) { session.dispatch({ kind: 'drop', creatureId: id, spot }); const v = before.volume[id]; if (v !== undefined) session.dispatch({ kind: 'volume', creatureId: id, value: v }); if (before.muted[id]) session.dispatch({ kind: 'mute', creatureId: id }); } });
        syncScene();
        if (before.spots.some(Boolean)) session.countIn = false;
      }
      if (lessonRef.current === 'play') { selectLevel(stage.id, levelRef.current); if (kindOf(stage.id, levelRef.current) >= 2) placeBand(); }
      setReady(true);
    })();
    const unsub = engine.onInterrupted(() => setPaused(true));
    const app = AppState.addEventListener('change', (s) => {
      if (s !== 'active') { engine.pause(); setPaused(true); if (session.recorder) stopRecording(); }
    });
    let raf = 0;
    let lastBeat = -1;
    const loop = () => {
      // Every write re-runs the scene on the UI thread, so only write when the beat moved enough to be seen (~16 ms of music).
      // Every beat write re-runs the whole scene on the UI thread: throttled by time (not by beats, so slow songs stay smooth): ~33 ms resting, ~12 ms while anything moves.
      const moving = sv.drags.value.length > 0 || sv.celebration.value !== null || sv.popup.value !== null || sv.coach.value !== null || sv.taps.value.length > 0 || sv.returning.value.length > 0 || sv.reward.value !== null;
      if (engine.state === 'running') { const b = engine.positionBeats(); if (Math.abs(b - lastBeat) >= (stage.bpm / 60) * (moving ? 0.012 : 0.033)) { lastBeat = b; sv.beat.value = b; } }
      const rw = session.reward;
      if (rw && !session.celebrating) {
        const total = Math.max(1, rw.startBeat - rw.fromBeat);
        const left = Math.max(0, rw.startBeat - sv.beat.value);
        { const sg = songIdentity(stage, rw.comboId); sv.reward.value = { progress: Math.min(1, Math.max(0, 1 - left / total)), song: { symbol: sg.symbol, color: sg.color } }; }
        const totalBars = Math.max(1, Math.round(total / TUNING.beatsPerBar));
        const done = Math.min(totalBars, Math.floor(totalBars - left / TUNING.beatsPerBar));
        setRewardDots((v) => (v && v.done === done && v.total === totalBars ? v : { done, total: totalBars }));
      } else if (sv.reward.value) { sv.reward.value = null; setRewardDots(null); }
      if (sv.returning.value.length) {
        const t0 = now();
        const keep = sv.returning.value.filter((r) => t0 - r.since < TUNING.hopMs + 40);
        if (keep.length !== sv.returning.value.length) sv.returning.value = keep;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { alive = false; clearTimeout(finishTimer.current); rememberBand(stage.id, lessonRef.current === 'play' ? emptyStage() : session.state); cancelAnimationFrame(raf); unsub(); app.remove(); engine.stop(); };
  }, []);

  const stopRecording = useCallback(() => {
    if (!session.recorder) return;
    const names = progressRef.current.songs.map((s) => { const k = defaultNameNumber(s.name); return k === null ? s.name : t('songs.defaultName', { n: k }); }); // "Song 2" and "שיר 2" are the same name
    const song = session.stopRecording({ id: `song_${Date.now()}`, name: autoName(names, (n) => t('songs.defaultName', { n })), createdAt: Date.now() });
    setRecording(false);
    setRecBars(0);
    if (song) { track('song_saved'); addSong(song); setSaved(song); setExportMsg(null); }
    else { track('song_too_short'); showToast({ icons: ['record'], text: t('rec.tooShort') }); } // under one full bar nothing is kept: say so instead of silently dropping it
  }, [session, addSong]);

  const onRecord = () => {
    if (recording) return stopRecording();
    if (progressRef.current.songs.length >= TUNING.maxSongs) return setLimitMsg(true);
    session.startRecording(); track('record_start', { stage: stage.id });
    setRecording(true);
    if (!progressRef.current.coachRecordDone) update((p) => ({ ...p, coachRecordDone: true }));
  };

  const world = (): World => {
    const on = lessonRef.current === 'play', lvl = kindOf(stage.id, levelRef.current), step = on ? lessonStepNow() : 99;
    return { layout: layoutRef.current, scrollX: sv.scrollX.value, trayIds: stage.creatures.map((c) => c.id), onStage: session.state.spots, popup: sv.popup.value ? { spot: sv.popup.value.spot, creatureId: sv.popup.value.creatureId } : null, volumeOf: (id) => session.state.volume[id] ?? 1, trayHidden: !trayOpen.current, canPick: on ? (id) => lessonPickable(lvl, stage, step, id) : undefined, locked: on && (lvl === 1 || lvl === 4 || lvl === 5), tapOnly: on && lvl === 2, holdOnly: on && lvl === 3, noHide: on };
  };

  /** A singer of the lit group landed: a coin flies to the counter, stars burst, and when the fourth is in the whole song plays and the success card follows. */
  const lessonLanded = (stepBefore: number, spot: number) => {
    const l = layoutRef.current, sp = l.spots[spot]!;
    const step = lessonStepNow(), no = levelRef.current, lvl = kindOf(stage.id, no);
    if (step <= stepBefore) return;
    const t0 = sv.timeMs.value;
    lessonMeta.fx = [...lessonMeta.fx, ...Array.from({ length: step - stepBefore }, (_, k) => ({ x: sp.x, y: sp.y - l.size * 0.6, t0: t0 + k * 200, slot: stepBefore + k }))];
    if (!reduceMotion) sv.taps.value = [...sv.taps.value.filter((e) => t0 - e.t0 < 1400), { x: sp.x, y: sp.y - l.size * 0.5, t0, kind: 'star' }];
    if (step >= lessonSteps(no, stage.id)) {
      if (lvl !== 5) { hapticSuccess(); engine.playSfx('combo'); } // level 5 has the combo's own celebration
      if (lvl !== 5) sv.taps.value = [...sv.taps.value.filter((e) => t0 - e.t0 < 1400), ...[0.18, 0.38, 0.62, 0.82].map((f, i) => ({ x: l.W * f, y: l.stageH * (0.28 + 0.1 * (i % 2)), t0, kind: 'spark' as const }))];
      const coins = lessonTotalCoins(no, stage.id), key = levelKey(stage.id, no);
      const earnedStars = findIsSearch() && lvl === 5 ? starsByHelp(helpRef.current.max) : 3;
      track('level_done', { stage: stage.id, level: no, stars: earnedStars, at_s: secondsSince(visit.t0) }); visit.levels++;
      update((p) => {
        const stars = { ...p.lessonStars, [key]: bestStars(p.lessonStars[key] ?? (p.lessonsDone.includes(key) ? 3 : undefined), earnedStars) }; // a level finished before stars were kept counts as 3
        return p.lessonsDone.includes(key) ? { ...p, lessonStars: stars } : { ...p, lessonsDone: [...p.lessonsDone, key], lessonStars: stars, coins: p.coins + coins, firstDropDone: true };
      });
      const finish = () => { clearTimeout(finishTimer.current); clearTimeout(skipTimer.current); finishNow.current = null; setSkippable(false); engine.playSfx('goal'); session.dispatch({ kind: 'endSolo' }); sv.popup.value = null; syncScene(); setLesson('done'); };
      finishNow.current = finish;
      finishTimer.current = setTimeout(finish, lessonFinishMs(no, stage.id));
      skipTimer.current = setTimeout(() => setSkippable(true), 1800); // an impatient child can tap the celebration away once it has been seen for a moment
    }
    publishLesson();
  };
  /** After the last level: straight into free play, with the band of the last level still on stage and playing. */
  const freePlay = () => { clearTimeout(finishTimer.current); clearTimeout(skipTimer.current); finishNow.current = null; setSkippable(false); sv.popup.value = null; sv.coach.value = null; sv.lesson.value = null; lessonRef.current = null; setLesson(null); };
  /** Leaves the level (without finishing it) for the level map. */
  const toMap = () => {
    clearTimeout(finishTimer.current); clearTimeout(skipTimer.current); finishNow.current = null; setSkippable(false);
    // coming from a success card: the humling walks from the level just finished to the one that waits now
    hopFromRef.current = lessonRef.current === 'done' ? levelRef.current : 0;
    session.dispatch({ kind: 'endSolo' });
    sv.popup.value = null; sv.coach.value = null;
    setLesson('map');
  };
  /** Levels 2 and 3 start with a ready-made band that hops on, already playing. */
  function placeBand() {
    const l = layoutRef.current, band = levelBand(kindOf(stage.id, levelRef.current), stage);
    if (!band) return;
    band.ids.forEach((id, k) => {
      const i = stage.creatures.findIndex((c) => c.id === id);
      anim.set(id, { since: now() + k * 140, from: { x: l.slotPos[i]!.x - sv.scrollX.value, y: l.slotPos[i]!.y } });
      session.dispatch({ kind: 'drop', creatureId: id, spot: band.spots[k]! });
    });
    session.countIn = false;
    silencedRef.current = false; wokenRef.current = false;
    quietRef.current = false; raisedRef.current = false;
    swapsRef.current = 0;
    comboFoundRef.current = false;
    wrongRef.current = 0;
    helpRef.current = { tier: 0, max: 0, manual: 0, wrongBase: 0 };
    syncScene();
  }
  const startLevel = (next: LessonLevel) => {
    const l = layoutRef.current;
    session.state.spots.forEach((id, spot) => { if (id) goBackAll(id, l.spots[spot]!); });
    session.dispatch({ kind: 'clear' });
    sv.coach.value = null; sv.popup.value = null;
    sv.taps.value = [];
    lessonMeta.step = -1; lessonMeta.fx = [];
    levelRef.current = next; lessonRef.current = 'play';
    selectLevel(stage.id, next);
    track('level_start', { stage: stage.id, level: next });
    setLevel(next); setLesson('play'); setRun((n) => n + 1);
    scrollTrayTo(0, 300);
    placeBand();
  };
  const scrollToLit = () => {
    const kind = kindOf(stage.id, levelRef.current);
    if (kind === 2) { scrollTrayTo(sv.scrollX.value + (lessonDir || 1) * layoutRef.current.W * 0.6, 600); return; }
    if (kind === 5) {
      const slot = litFirstSlot(stage, layoutRef.current, sv.scrollX.value, findLit(stage, session.state.spots, helpRef.current.tier));
      const target = slot !== null ? slotScrollTarget(layoutRef.current, sv.scrollX.value, slot) : null;
      if (target !== null) scrollTrayTo(target, 700);
      return;
    }
    const lit = lessonLit(lessonStep(stage, session.state.spots));
    const target = lit ? lessonScrollTarget(stage, layoutRef.current, sv.scrollX.value, lit) : null;
    if (target !== null) scrollTrayTo(target, 700);
  };

  const apply = (ev: GestureEvent) => {
    const l = layoutRef.current;
    const lessonOn = lessonRef.current === 'play';
    if (lessonOn && ev.type === 'trayTap' && !lessonPickable(kindOf(stage.id, levelRef.current), stage, lessonStepNow(), ev.creatureId)) return; // a dark group (a screen reader can reach it)
    const occupant = ev.type === 'drop' ? session.state.spots[ev.spot] : null;
    const takeable = kindOf(stage.id, levelRef.current) === 5 && findIsSearch() && !!occupant && findWrong(stage, occupant) && !(findIsFix() && ev.type === 'drop' && findWrong(stage, ev.creatureId)); // a find level with a free choice: a wrong singer can be replaced by another try (in a fix level only by a right one: a wrong for a wrong would leave the place empty)
    if (lessonOn && kindOf(stage.id, levelRef.current) !== 4 && !takeable && ev.type === 'drop' && session.state.spots[ev.spot]) { apply({ type: 'returnToTray', touch: ev.touch, creatureId: ev.creatureId, p: ev.p }); return; } // never take another singer's place
    const withoutDrag = (id: string) => sv.drags.value.filter((d) => d.id !== id);
    const goBack = (id: string, from: { x: number; y: number }) => {
      const r: ReturningCreature = { id, since: now(), from };
      sv.returning.value = [...sv.returning.value.filter((x) => x.id !== id), r];
    };
    switch (ev.type) {
      case 'pickup':
        hapticLight();
        engine.playSfx('pickup');
        sv.drags.value = [...withoutDrag(ev.creatureId), { id: ev.creatureId, x: ev.p.x, y: ev.p.y }];
        break;
      case 'drag':
        sv.drags.value = sv.drags.value.map((d) => (d.id === ev.creatureId ? { ...d, x: ev.p.x, y: ev.p.y } : d));
        break;
      case 'drop': {
        sv.drags.value = withoutDrag(ev.creatureId);
        const old = session.state.spots[ev.spot];
        if (old && old !== ev.creatureId) goBack(old, l.spots[ev.spot]!);
        anim.set(ev.creatureId, { since: now(), from: { x: ev.p.x, y: ev.p.y + l.size * 0.6 } });
        hapticMedium();
        const stepBefore = lessonOn ? lessonStepNow() : 0;
        if (lessonOn && kindOf(stage.id, levelRef.current) === 4 && old && old !== ev.creatureId) swapsRef.current += 1; // a singer took the place of another
        { const t0 = sv.timeMs.value, sp = l.spots[ev.spot]!; sv.taps.value = [...sv.taps.value.filter((e) => t0 - e.t0 < 1400), { x: sp.x, y: sp.y - l.size * 0.3, t0, kind: 'drop', color: lessonOn && kindOf(stage.id, levelRef.current) === 1 ? LAYER_COLORS[LESSON_LAYERS[stepBefore] ?? 'voice'] : stage.palette.glow }]; }
        engine.playSfx('pop', lessonOn ? popRate(stage.key, Math.min(5, stepBefore + 1)) : popRate(stage.key, ev.spot)); // in the lesson every singer sings a higher note than the last
        session.dispatch({ kind: 'drop', creatureId: ev.creatureId, spot: ev.spot });
        if (lessonOn && kindOf(stage.id, levelRef.current) === 5) findRetarget(stage, session.state.spots);
        if (!progressRef.current.firstDropDone) {
          session.countIn = false;
          update((p) => ({ ...p, firstDropDone: true }));
        }
        syncScene();
        if (lessonOn) lessonLanded(stepBefore, ev.spot);
        if (lessonOn && kindOf(stage.id, levelRef.current) === 5 && findIsSearch() && findWrong(stage, ev.creatureId)) { // not in the secret: it stays a moment, then hops back to the menu
          wrongRef.current += 1;
          const id = ev.creatureId, spot = ev.spot;
          setTimeout(() => { if (lessonRef.current === 'play' && session.state.spots[spot] === id) applyRef.current({ type: 'remove', touch: -1, creatureId: id, p: layoutRef.current.spots[spot]! }); }, 1300);
        }
        break;
      }
      case 'returnToTray':
        sv.drags.value = withoutDrag(ev.creatureId);
        goBack(ev.creatureId, { x: ev.p.x, y: ev.p.y + l.size * 0.6 });
        break;
      case 'remove':
        sv.drags.value = withoutDrag(ev.creatureId);
        goBack(ev.creatureId, { x: ev.p.x, y: ev.p.y + l.size * 0.6 });
        session.dispatch({ kind: 'remove', creatureId: ev.creatureId });
        engine.playSfx('remove');
        hapticLight();
        syncScene();
        break;
      case 'tap': {
        hapticLight();
        if (!progressRef.current.coachTapDone) update((p) => ({ ...p, coachTapDone: true }));
        const stepBefore = lessonOn ? lessonStepNow() : 0;
        engine.playSfx(session.state.muted[ev.creatureId] ? 'unmute' : 'mute');
        session.dispatch({ kind: 'mute', creatureId: ev.creatureId });
        if (lessonOn && session.state.muted[ev.creatureId]) silencedRef.current = true;
        syncScene();
        if (lessonOn) lessonLanded(stepBefore, session.state.spots.indexOf(ev.creatureId));
        break;
      }
      case 'longPress': {
        hapticMedium();
        if (!progressRef.current.coachHoldDone) update((p) => ({ ...p, coachHoldDone: true }));
        const spot = session.state.spots.indexOf(ev.creatureId);
        if (spot >= 0) sv.popup.value = { spot, creatureId: ev.creatureId, volume: session.state.volume[ev.creatureId] ?? 1, solo: session.state.solo === ev.creatureId };
        break;
      }
      case 'volumeSet': {
        const stepBefore = lessonOn ? lessonStepNow() : 0;
        session.dispatch({ kind: 'volume', creatureId: ev.creatureId, value: ev.value });
        if (lessonOn && ev.value < QUIET_BELOW) quietRef.current = true;
        syncScene();
        if (lessonOn) lessonLanded(stepBefore, session.state.spots.indexOf(ev.creatureId));
        break;
      }
      case 'popupSolo': {
        hapticMedium();
        const stepBefore = lessonOn ? lessonStepNow() : 0;
        session.dispatch({ kind: 'solo', creatureId: ev.creatureId });
        syncScene();
        if (lessonOn) lessonLanded(stepBefore, session.state.spots.indexOf(ev.creatureId));
        break;
      }
      case 'trayTap': {
        const i = stage.creatures.findIndex((c) => c.id === ev.creatureId);
        // a full stage: the new singer takes the place of one of the same kind (else a muted one, else the first), which hops back to the menu
        const spot = nextFreeSpot(session.state) >= 0 ? nextFreeSpot(session.state) : swapSpot(session.state, (id) => stage.creatures.find((c) => c.id === id)?.layer, ev.creatureId);
        if (i < 0) break;
        apply({ type: 'drop', touch: -1, creatureId: ev.creatureId, spot, p: { x: l.slotPos[i]!.x - sv.scrollX.value, y: l.slotPos[i]!.y - l.size * 0.6 } });
        break;
      }
      case 'popupClose':
        sv.popup.value = null;
        break;
      case 'trayHide':
      case 'trayShow':
        trayOpen.current = ev.type === 'trayShow';
        sv.trayK.value = withTiming(trayOpen.current ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) });
        break;
      case 'tapEmpty': {
        session.dispatch({ kind: 'endSolo' });
        syncScene();
        if (ev.p.y < l.stageH) { // the world's toy: tapping the scenery plays a note of the scale, with an effect
          const deg = Math.max(0, Math.min(5, Math.floor((ev.p.x / l.W) * 6)));
          engine.playSfx('pop', popRate(stage.key, deg) * 2);
          const kind = stage.id === 'pond' || stage.id === 'neon' ? 'ripple' : stage.id === 'fair' ? 'spark' : 'star';
          const t0 = sv.timeMs.value;
          sv.taps.value = [...sv.taps.value.filter((e) => t0 - e.t0 < 1400), { x: ev.p.x, y: ev.p.y, t0, kind }];
        }
        break;
      }
      case 'scroll':
        sv.scrollX.value = ev.scrollX;
        syncEdges();
        break;
      case 'fling':
        flingTray(ev.velocity);
        break;
    }
  };

  const applyRef = useRef(apply);
  applyRef.current = apply;
  const syncEdges = () => {
    const l = layoutRef.current, x = sv.scrollX.value;
    const left = x > 8, right = x < l.scrollMax - 8;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  };
  /** The menu keeps gliding after a throw and slows down smoothly; a touch stops it (touchFn). */
  const flingTray = (v0: number) => {
    cancelAnimationFrame(scrollAnim.current);
    let v = v0, last = Date.now();
    const step = () => {
      const now = Date.now(), dt = Math.min(48, now - last);
      last = now;
      const r = flingStep(sv.scrollX.value, v, dt, layoutRef.current.scrollMax);
      sv.scrollX.value = r.x; v = r.v;
      syncEdges();
      if (v !== 0) scrollAnim.current = requestAnimationFrame(step);
    };
    scrollAnim.current = requestAnimationFrame(step);
  };
  const scrollTrayTo = (target: number, ms = 380) => {
    cancelAnimationFrame(scrollAnim.current);
    const from = sv.scrollX.value, t0 = Date.now();
    const to = Math.max(0, Math.min(layoutRef.current.scrollMax, target));
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      sv.scrollX.value = from + (to - from) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      syncEdges();
      if (k < 1) scrollAnim.current = requestAnimationFrame(step);
    };
    step();
  };
  const touchFn = (kind: 'start' | 'move' | 'end' | 'cancel') => (e: GestureResponderEvent) => {
    // Lift/cancel events must always be handled: dropping them while paused left a creature stuck in the "dragged" list, drawn big and forever.
    if ((!ready || paused || lessonRef.current === 'done' || lessonRef.current === 'map') && kind !== 'end' && kind !== 'cancel') return;
    lastTouch.current = Date.now();
    if (kind === 'start') cancelAnimationFrame(scrollAnim.current); // a touch catches a gliding menu
    if (kind === 'start' && tracker.activeCount === 0 && sv.drags.value.length) sv.drags.value = [];
    if (kind === 'start' && !reduceMotion) { const t0 = sv.timeMs.value, q = e.nativeEvent.changedTouches[0]; if (q) sv.taps.value = [...sv.taps.value.filter((x) => t0 - x.t0 < 1400), { x: q.pageX, y: q.pageY, t0, kind: 'press' }]; }
    const ts = Date.now();
    for (const tc of e.nativeEvent.changedTouches) {
      const p = { x: tc.pageX, y: tc.pageY };
      const id = Number(tc.identifier);
      const evs =
        kind === 'start' ? tracker.start(id, p, ts, world()) :
        kind === 'move' ? tracker.move(id, p, ts, world()) :
        kind === 'end' ? tracker.end(id, p, ts, world()) : tracker.cancel(id, world());
      evs.forEach(apply);
      if ((kind === 'end' || kind === 'cancel') && tracker.activeCount === 0 && sv.drags.value.length) sv.drags.value = []; // no finger is down, so nothing can still be dragged
      if (kind === 'start' && tracker.hasPendingLongPress) setTimeout(() => tracker.tick(Date.now(), world()).forEach(apply), TUNING.longPressMs + 10);
    }
  };

  // The wordless coach (see core/coach.ts): every half second decide whether a hand should show the next step, and which one.
  useEffect(() => {
    const id = setInterval(() => {
      const pr = progressRef.current;
      const st = session.state;
      const onStage = st.spots.filter(Boolean).length;
      if (lessonRef.current === 'play') {
        // The first lesson takes over the coach: a hand shows the lit group's drag (or slides the menu towards it), and the menu slides by itself when nobody does.
        setRecordCue(false);
        if (!ready || paused) return;
        const l = layoutRef.current, lvl = kindOf(stage.id, levelRef.current), step = lessonStepNow();
        const pop = sv.popup.value;
        // A find level with a free choice shows no hand at first: help climbs a ladder (see helpTier) with the time nobody did anything, with wrong tries, and with the help button.
        const search = lvl === 5 && findIsSearch(), h = helpRef.current;
        if (search && step < lessonSteps(levelRef.current, stage.id) - 1) {
          const quiet = Date.now() - Math.max(lastTouch.current, lessonMeta.sinceMs);
          const tier = Math.max(h.manual, helpTier(tracker.activeCount > 0 ? 0 : quiet, wrongRef.current - h.wrongBase, stage.bpm, findIsInvite(), stage.loopBars));
          if (tier !== h.tier) { h.tier = tier; h.max = Math.max(h.max, tier); track('help_tier', { stage: stage.id, level: levelRef.current, tier }); publishRef.current(); }
          if (tier >= 3 && Date.now() - autoScrollAt.current > 2500) { autoScrollAt.current = Date.now(); const id = level5Missing(stage, st.spots)[0]; if (id && findIsFix()) { const sp = findGhostSpots()[level5Plan(stage).needed.indexOf(id)]!; applyRef.current({ type: 'drop', touch: -1, creatureId: id, spot: sp, p: l.spots[sp]! }); } else if (id) applyRef.current({ type: 'trayTap', creatureId: id }); } // the last help: the right singer hops onto the stage by itself
        }
        const cue = lvl === 1 ? lessonCue(stage, l, sv.scrollX.value, st.spots, step) : lvl === 2 ? level2Cue(stage, l, sv.scrollX.value, st.spots, st.muted, step) : lvl === 3 ? level3Cue(stage, st.spots, st.volume, pop ? { spot: pop.spot } : null, step) : lvl === 4 ? level4Cue(stage, l, sv.scrollX.value, st.spots, step) : search && h.tier < 1 && !(findIsFix() && !progressRef.current.lessonsDone.includes(levelKey(stage.id, levelRef.current))) ? null : level5Cue(stage, l, sv.scrollX.value, st.spots);
        const cur = sv.coach.value;
      if (cue && cue.kind !== cur?.kind) track('coach_cue', { stage: stage.id, kind: cue.kind }); // a hint appeared: the child was idle or stuck
        if ((cue?.kind ?? null) !== (cur?.kind ?? null) || (cue?.spot ?? -1) !== (cur?.spot ?? -1) || (cue?.slot ?? -1) !== (cur?.slot ?? -1) || (cue?.dir ?? 0) !== (cur?.dir ?? 0)) sv.coach.value = cue;
        const lits = lvl === 5 ? findLit(stage, st.spots, h.tier) : undefined;
        const dir = cue?.kind === 'swipe' ? (cue.dir ?? 1) : search ? litDirection(stage, l, sv.scrollX.value, lits) : 0;
        setLessonDir((d) => (d === dir ? d : dir));
        const lit = lvl === 1 ? lessonLit(step) : null, idle = Date.now() - lastTouch.current;
        if ((lit || lvl === 5) && dir !== 0 && tracker.activeCount === 0 && idle > LESSON_SCROLL_WAIT_MS && Date.now() - lessonMeta.sinceMs > LESSON_SCROLL_WAIT_MS && Date.now() - autoScrollAt.current > 2000) {
          const slot = lvl === 5 ? (search ? litFirstSlot(stage, l, sv.scrollX.value, lits) : cue!.slot) : null;
          const target = lvl === 5 ? (slot === null ? null : slotScrollTarget(l, sv.scrollX.value, slot)) : lessonScrollTarget(stage, l, sv.scrollX.value, lit!);
          if (target !== null) { autoScrollAt.current = Date.now(); scrollTrayTo(target, 900); }
        }
        return;
      }
      // A new player who has not touched anything for a while: one singer hops onto the stage by itself, so the music starts and the idea is clear without words.
      if (ready && !paused && !book && !recording && !gate && !autoDemo.current && !pr.firstDropDone && onStage === 0 && Date.now() - lastTouch.current > 9000) {
        autoDemo.current = true;
        const first = stage.creatures[0];
        if (first) applyRef.current({ type: 'trayTap', creatureId: first.id });
      }
      if (onStage >= 3 && !pr.coachMoreDone) update((p) => (p.coachMoreDone ? p : { ...p, coachMoreDone: true }));
      let cue: CoachCue | null = null;
      if (ready && !paused && !book && !recording && !gate && !sv.popup.value) {
        const kind = coachKind({ onStage, firstDropDone: pr.firstDropDone, moreDone: pr.coachMoreDone || onStage >= 3, tapDone: pr.coachTapDone, holdDone: pr.coachHoldDone, recordDone: pr.coachRecordDone || pr.songs.length > 0, idleMs: Date.now() - lastTouch.current });
        const l = layoutRef.current;
        if (kind === 'drag') cue = { kind, slot: pickSlot(stage.creatures.map((c) => c.id), new Set(st.spots.filter((x): x is string => !!x)), l.slotPos.map((p) => p.x - sv.scrollX.value), l.W), spot: pickSpot(st.spots) };
        else if (kind === 'tap' || kind === 'hold') cue = { kind, slot: -1, spot: pickTapSpot(st.spots, st.muted) };
        setRecordCue(kind === 'record');
      } else setRecordCue(false);
      const cur = sv.coach.value;
      if ((cue?.kind ?? null) !== (cur?.kind ?? null) || (cue?.spot ?? -1) !== (cur?.spot ?? -1) || (cue?.slot ?? -1) !== (cur?.slot ?? -1)) sv.coach.value = cue;
    }, 500);
    return () => clearInterval(id);
  }, [ready, paused, book, recording, gate, session, sv, stage, update]);

  // The menu holds more singers than fit: show it once by itself (a small slide and back), and keep arrows at the edges where more singers are hidden.
  useEffect(() => {
    syncEdges();
    if (!ready || peeked.current || layout.scrollMax <= 0) return;
    peeked.current = true;
    if (lessonRef.current === 'play') return; // the lesson shows the menu its own way
    const a = setTimeout(() => scrollTrayTo(Math.min(layout.scrollMax, layout.W * 0.32), 700), 1400);
    const b = setTimeout(() => { if (Date.now() - lastTouch.current > 1500) scrollTrayTo(0, 700); }, 3000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [ready, layout.scrollMax]);
  useEffect(() => () => cancelAnimationFrame(scrollAnim.current), []);

  // the art of the full-screen moments (level map, success card, level banner) is drawn by the scene
  useEffect(() => {
    const since = sv.timeMs.value;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (lesson === 'map') {
      const states = levelMapStates(stage.id, progress.lessonsDone);
      const cur = states.find((q) => q.state === 'current');
      const from = hopFromRef.current;
      hopFromRef.current = 0;
      sv.screen.value = { kind: 'map', since, level: cur?.level ?? 0, hopFrom: cur && from > 0 && cur.level === from + 1 ? from : !cur && from > 0 ? from : 0, states: states.map((q) => q.state), mapStars: levelMapStars(stage.id, progress.lessonStars), critters: stage.combos.filter((cb) => progress.discoveredCombos.includes(cb.id)).map((cb) => { const sg = songIdentity(stage, cb.id); return { symbol: sg.symbol, color: sg.color }; }), rtl, steps: 0, last: false };
    } else if (lesson === 'done') {
      sv.screen.value = { kind: 'done', since, level, hopFrom: 0, states: [], rtl, steps: lessonSteps(level, stage.id), last: level === LESSON_LEVELS[LESSON_LEVELS.length - 1], stars: kindOf(stage.id, level) === 5 && findIsSearch() ? starsByHelp(helpRef.current.max) : 3 };
    } else if (lesson === 'play') {
      sv.screen.value = { kind: 'intro', since, level, hopFrom: 0, states: [], rtl, steps: 0, last: false };
      timer = setTimeout(() => { if (sv.screen.value?.kind === 'intro') sv.screen.value = null; }, 2700);
    } else sv.screen.value = null;
    return () => clearTimeout(timer);
  }, [lesson, run]);

  const chrome = lesson !== 'play' && lesson !== 'map' && lesson !== 'done'; // the usual buttons and HUD: not during a level, nor over the map or the success card
  const row = rtl ? 'row-reverse' : 'row';

  return (
    <AccentContext.Provider value={stage.palette.glow}>
    <View style={styles.root}>
      <SceneCanvas sv={sv} width={width} height={height} />
      <View style={StyleSheet.absoluteFill} onTouchStart={touchFn('start')} onTouchMove={touchFn('move')} onTouchEnd={touchFn('end')} onTouchCancel={touchFn('cancel')} />

      {lesson === 'play' && (
        <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 6, left: insets.left + 10, right: insets.right + 10, flexDirection: row, justifyContent: 'space-between' }]}>
          <IconButton icon="back" label={t('a11y.back')} onPress={onBack} />
          <View style={{ flexDirection: row, gap: 10, alignItems: 'center' }}>
            {kindOf(stage.id, level) === 5 && findIsSearch() && <IconButton icon="help" label={t('a11y.hint')} onPress={() => { const h = helpRef.current; h.manual = Math.min(3, Math.max(h.tier, h.manual) + 1); lastTouch.current = Date.now(); publishRef.current(); }} />}
            {progress.lessonsDone.length > 0 ? <IconButton icon="close" label={t('a11y.levelMap')} onPress={toMap} /> : <View />}
          </View>
        </View>
      )}
      {chrome && <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 6, left: insets.left + 10, right: insets.right + 10, flexDirection: row }]}>
        <IconButton icon="back" label={t('a11y.back')} onPress={onBack} />
        <View style={{ flex: 1, alignItems: 'center' }}><StageHud stage={stage} state={session.state} discovered={progress.discoveredCombos} compact={width < 700} row={row} /></View>
        <View style={{ flexDirection: row, gap: 10, alignItems: 'center' }}>
          {recording && (() => {
            const secs = Math.round(recBars * barSec(stage.bpm));
            const warn = recBars >= warnBars(stage.bpm);
            return <Text style={[styles.rec, warn && styles.recWarn]} accessibilityLabel={t(secs === 1 ? 'a11y.recordingTime.one' : 'a11y.recordingTime', { n: secs })}>{`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}</Text>;
          })()}
          <View><RecordPulse on={recordCue && !recording} /><IconButton primary icon={recording ? 'stop' : 'record'} label={recording ? t('a11y.stopRecord') : t('a11y.record')} caption={recording ? t('ui.stop') : t('ui.record')} color={recording ? '#FFFFFF' : COLORS.rec} bg={recording ? COLORS.rec : undefined} onPress={onRecord} /></View>
          {/* The secrets are the heart of the game: the one big gold button. Everything else sits in the menu. */}
          <IconButton icon="combos" label={t('a11y.comboBook')} caption={t('ui.combos')} size={MIN_TOUCH + 8} color="#2A1F00" bg="#FFD84D" onPress={() => setBook(true)} />
          {recording ? <View style={{ width: MIN_TOUCH, height: MIN_TOUCH }} /> : <IconButton icon="gear" label={t('a11y.menu')} onPress={() => setWorlds((v) => !v)} />}{/* while recording the gear's place stays empty, so the stop button is exactly where the record button was */}
        </View>
      </View>}
      {chrome && <View pointerEvents="box-none" style={[styles.clear, { left: insets.left + 14, top: layout.stageH - 84 }]}>
        <IconButton icon="dice" label={t('a11y.surprise')} caption={t('ui.surprise')} onPress={() => {
          const l = layoutRef.current;
          for (const id of session.state.spots) if (id) goBackAll(id, l.spots[session.state.spots.indexOf(id)]!);
          session.dispatch({ kind: 'clear' });
          randomBand(stage).forEach((id, spot) => {
            anim.set(id, { since: now() + spot * 90, from: l.slotPos[stage.creatures.findIndex((c) => c.id === id)]! });
            session.dispatch({ kind: 'drop', creatureId: id, spot });
          });
          engine.playSfx('goal');
          syncScene();
        }} />
      </View>}

      {chrome && (() => {
        // The one mission of the stage: the sticker goal that is closest to done, as a big picture with its progress pips (no words needed).
        const next = session.goals.progress(session.state, session.discoveredInStage).filter((g) => !g.done).sort((a, b) => b.n / b.total - a.n / a.total)[0];
        if (!next) return null;
        const mkey = `${next.id}:${next.n}`;
        if (mkey !== missionKey.current) { missionKey.current = mkey; clearTimeout(missionTimer.current); missionTimer.current = setTimeout(() => setMissionOn(false), 4500); if (!missionOn) queueMicrotask(() => setMissionOn(true)); } // the mission shows for a few seconds when it changes, then gets out of the way of the singers
        if (!missionOn) return null;
        return (
          <View pointerEvents="none" style={[styles.mission, { top: insets.top + 74 }]} accessibilityLabel={`${t(`goal.${next.id}` as StringKey)}, ${t('a11y.progress', { n: next.n, m: next.total })}`}>
            <View style={styles.missionIcon}><Icon name={GOAL_ICON[next.id]} size={22} color="#2A1F00" /></View>
            <View style={{ gap: 4 }}>
              <Text style={styles.missionText} numberOfLines={1}>{t(`goal.${next.id}` as StringKey)}</Text>
              <View style={{ flexDirection: 'row', gap: 5 }}>
                {Array.from({ length: next.total }, (_, i) => <View key={i} style={[styles.missionPip, i < next.n && styles.missionPipOn]} />)}
              </View>
            </View>
          </View>
        );
      })()}
      {book && <ComboBook stage={stage} session={session} discovered={progress.discoveredCombos} variants={progress.songVariants} onClose={() => setBook(false)} onReplay={(id) => { track('combo_replay', { stage: stage.id, combo: id }); setBook(false); session.replayCombo(id); }} />}
      {screenReader && ready && (
        <>
          <ScrollView horizontal style={[styles.srTray, { top: layout.tray.y, height: layout.tray.h }]} contentContainerStyle={{ alignItems: 'center' }}>
            {stage.creatures.map((c, i) => {
              const on = session.state.spots.includes(c.id);
              const lay = t(`layer.${c.layer}` as StringKey), num = (i % TUNING.perLayer) + 1;
              const label = on ? t('a11y.singerOnStage', { layer: lay, n: num }) : t('a11y.creature', { layer: lay, n: num });
              return <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={label} style={styles.srBtn}
                onPress={() => (on ? (session.dispatch({ kind: 'remove', creatureId: c.id }), syncScene()) : apply({ type: 'trayTap', creatureId: c.id }))} />;
            })}
          </ScrollView>
          {chrome && session.state.spots.map((id, spot) => {
            if (!id) return null;
            const c = stage.creatures.find((q) => q.id === id)!;
            const sp = layout.spots[spot]!;
            const label = t('a11y.singerOnStage', { layer: t(`layer.${c.layer}` as StringKey), n: (stage.creatures.indexOf(c) % TUNING.perLayer) + 1 });
            const level = Math.round((session.state.volume[id] ?? 1) * 100);
            return (
              <Pressable key={id} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: `${level}%${session.state.muted[id] ? ', ' + t('a11y.muted') : ''}` }}
                accessibilityActions={[{ name: 'increment', label: t('a11y.louder') }, { name: 'decrement', label: t('a11y.quieter') }, { name: 'activate', label: t('a11y.mute') }, { name: 'longpress', label: t('a11y.solo') }, { name: 'magicTap', label: t('a11y.remove') }]}
                onAccessibilityAction={(e) => {
                  const n = e.nativeEvent.actionName;
                  const v = session.state.volume[id] ?? 1;
                  if (n === 'increment') apply({ type: 'volumeSet', creatureId: id, value: Math.min(1, v + 0.1) });
                  else if (n === 'decrement') apply({ type: 'volumeSet', creatureId: id, value: Math.max(0, v - 0.1) });
                  else if (n === 'longpress') apply({ type: 'popupSolo', creatureId: id });
                  else if (n === 'magicTap') apply({ type: 'remove', touch: -1, creatureId: id, p: sp });
                  else apply({ type: 'tap', creatureId: id });
                }}
                onPress={() => apply({ type: 'tap', creatureId: id })}
                style={{ position: 'absolute', left: sp.x - layout.size / 2, top: sp.y - layout.size * 1.1, width: layout.size, height: layout.size * 1.1 }} />
            );
          })}
        </>
      )}
      {skippable && lesson === 'play' && <Pressable accessibilityRole="button" accessibilityLabel={t('a11y.skip')} style={StyleSheet.absoluteFill} onPress={() => finishNow.current?.()} />}
      {worlds && !recording && (
        <View style={[styles.worlds, styles.menu, { top: insets.top + 6 + 76, [rtl ? 'left' : 'right']: (rtl ? insets.left : insets.right) + 10 }]}>
          <View style={{ flexDirection: row, gap: 14 }}>
            <IconButton icon="note" label={t('a11y.songs')} caption={t('ui.songs')} onPress={() => { setWorlds(false); onSongs(); }} />
            <IconButton icon="help" label={t('a11y.help')} caption={t('ui.help')} onPress={() => { setWorlds(false); onHelp(); }} />
          </View>
          <View style={{ flexDirection: row, gap: 8, justifyContent: 'center' }}>
          {STAGES.filter((st) => st.id !== stage.id).map((st) => {
            const locked = !FREE_STAGE_IDS.includes(st.id) && !progress.unlocked;
            return (
              <Pressable key={st.id} accessibilityRole="button" accessibilityLabel={`${t(st.nameKey as StringKey)}${locked ? ', ' + t('select.locked') : ''}`} hitSlop={4}
                onPress={() => { setWorlds(false); if (st.id === stage.id) return; if (locked) onLocked(st.id); else onSwitch(st.id); }}
                style={[styles.world, { marginHorizontal: 0, width: 46, height: 46, borderRadius: 23, opacity: locked ? 0.55 : 1 }]}>
                <WorldIcon stageId={st.id} size={30} />
                {locked && <View style={styles.wlock}><Icon name="lock" size={14} color="#FFE8A3" /></View>}
              </Pressable>
            );
          })}
          </View>
        </View>
      )}
      {lesson === 'play' && lessonDir !== 0 && <TrayArrow side={lessonDir > 0 ? 'right' : 'left'} y={layout.tray.y + layout.tray.h / 2} offset={(lessonDir > 0 ? insets.right : insets.left) + 6} label={t(lessonDir > 0 ? 'a11y.trayRight' : 'a11y.trayLeft')} onPress={scrollToLit} />}
      {chrome && !book && (edges.left || edges.right) && (
        <>
          {edges.left && <TrayArrow side="left" y={layout.tray.y + layout.tray.h / 2} offset={insets.left + 6} label={t('a11y.trayLeft')} onPress={() => scrollTrayTo(sv.scrollX.value - layout.W * 0.7)} />}
          {edges.right && <TrayArrow side="right" y={layout.tray.y + layout.tray.h / 2} offset={insets.right + 6} label={t('a11y.trayRight')} onPress={() => scrollTrayTo(sv.scrollX.value + layout.W * 0.7)} />}
        </>
      )}
      {toast && (
        <View pointerEvents="none" accessibilityLiveRegion="polite" accessibilityLabel={toast.text} style={[styles.toast, { top: insets.top + 6 + 80 }]}>
          {toast.icons.map((n, i) => <Icon key={i} name={n} size={30} color="#2A1F00" />)}
          {toast.text ? <Text style={styles.toastText}>{toast.text}</Text> : null}
        </View>
      )}
      {rewardDots !== null && !book && (
        <View pointerEvents="none" style={[styles.rewardSecs, { top: Math.max(layout.H * 0.2, 96) + Math.max(30, layout.size * 0.26) + 10 }]}>
          <View style={{ flexDirection: 'row', gap: 6 }}>{Array.from({ length: rewardDots.total }, (_, i) => <View key={i} style={[styles.rdot, i < rewardDots.done && styles.rdotOn]} />)}</View>
        </View>
      )}
      {saved && (
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('rec.saved')}</Text>
            <Text style={styles.cardText}>{saved.name}</Text>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <IconButton icon="play" label={t('a11y.play')} caption={t('a11y.play')} onPress={() => { const id = saved.id; setSaved(null); onPlay(id); }} />
              <IconButton icon="share" label={t('songs.share')} caption={t('songs.share')} bg={exporting ? COLORS.accent : undefined} onPress={() => ask(() => { setExporting(true); void exportSong(engine, stage, saved).then((r) => { setExporting(false); setExportMsg(r); }); })} />
              <IconButton icon="download" label={t('rec.saveDevice')} caption={t('rec.saveDevice')} bg={exporting ? COLORS.accent : undefined} onPress={() => ask(() => { setExporting(true); void saveSongToDevice(engine, stage, saved).then((r) => { setExporting(false); setExportMsg(r); }); })} />
              <IconButton icon="close" label={t('a11y.close')} caption={t('a11y.close')} onPress={() => setSaved(null)} />
            </View>
            {exportMsg === 'saved' && <Text style={styles.ok}>{t('rec.savedDevice')}</Text>}
            {(exportMsg === 'storage' || exportMsg === 'error' || exportMsg === 'unavailable') && <Text style={styles.fail}>{t(exportMsg === 'storage' ? 'songs.storageFull' : 'songs.exportError')}</Text>}
          </View>
        </View>
      )}
      {limitMsg && (
        <View style={styles.overlay}>
          <View style={styles.card}>
            <IconButton icon="full" label={t('songs.limit')} onPress={() => setLimitMsg(false)} haptics={false} />
            <Text style={styles.cardText}>{t('songs.limit')}</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <IconButton icon="note" label={t('a11y.songs')} onPress={() => { setLimitMsg(false); onSongs(); }} />
              <IconButton icon="close" label={t('a11y.close')} onPress={() => setLimitMsg(false)} />
            </View>
          </View>
        </View>
      )}
      {lesson === 'play' && <LevelIntro key={run} level={level} stageH={layout.stageH} />}
      {lesson === 'done' && <LessonDone level={level} stageId={stage.id} onNext={level === LESSON_LEVELS[LESSON_LEVELS.length - 1] ? freePlay : toMap} />}
      {lesson === 'map' && <LevelMap levels={levelMapStates(stage.id, progress.lessonsDone)} coins={progress.coins} onPick={(n) => startLevel(n as LessonLevel)} onFree={() => setLesson(null)} onBack={onBack} />}
      {gate}
      {paused && (
        <View style={styles.overlay}>
          <IconButton icon="play" label={t('a11y.play')} size={96} onPress={() => { engine.resume(); setPaused(false); }} />
        </View>
      )}
    </View>
    </AccentContext.Provider>
  );

  function goBackAll(id: string, from: { x: number; y: number }) {
    sv.returning.value = [...sv.returning.value, { id, since: now(), from }];
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.sky },
  top: { position: 'absolute', alignItems: 'center' },
  world: { marginHorizontal: 10, width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(27,19,64,0.92)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
  clear: { position: 'absolute' },
  mission: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5, paddingHorizontal: 12, borderRadius: 26, backgroundColor: 'rgba(27,19,64,0.88)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' },
  missionIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: COLORS.glow, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  missionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', maxWidth: 220 },
  missionPip: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: 'rgba(255,255,255,0.22)' },
  missionPipOn: { backgroundColor: COLORS.glow },
  worlds: { position: 'absolute', gap: 6, zIndex: 5 },
  menu: { gap: 12, padding: 12, borderRadius: 22, backgroundColor: 'rgba(27,19,64,0.96)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center' },
  wlock: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(27,19,64,0.96)', alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFE8A3', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 24, elevation: 6 },
  toastText: { color: '#2A1F00', fontSize: 20, fontWeight: '800' },
  rec: { color: '#fff', fontSize: 18, fontWeight: '700', backgroundColor: COLORS.rec, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(10,6,32,0.6)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: COLORS.panel, padding: 24, borderRadius: 24, alignItems: 'center', gap: 16, maxWidth: 420 },
  rewardSecs: { position: 'absolute', alignSelf: 'center', backgroundColor: 'rgba(27,19,64,0.92)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 2, borderWidth: 2, borderColor: '#FFC857' },
  rdot: { width: 14, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.25)' },
  rdotOn: { backgroundColor: '#FFC857' },
  srTray: { position: 'absolute', left: 0, right: 0 },
  srBtn: { width: 72, height: 72, margin: 4 },
  cardTitle: { color: COLORS.glow, fontSize: 24, fontWeight: '800' },
  ok: { color: COLORS.ok, fontSize: 16, fontWeight: '700' },
  fail: { color: COLORS.danger, fontSize: 16, textAlign: 'center' },
  recWarn: { backgroundColor: '#FF1744', borderWidth: 2, borderColor: '#fff' },
  cardText: { color: COLORS.text, fontSize: 18, textAlign: 'center' },
});
