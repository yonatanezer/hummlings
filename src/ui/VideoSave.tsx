import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { getEngine } from '../audio';
import { getStage } from '../content';
import { saveSongVideo, videoAvailable, type VideoResult } from '../app/exportVideo';
import type { Song } from '../core/timeline';
import { t } from '../i18n';
import { useLang } from '../i18n/useLang';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { COLORS } from './theme';

/** "Save as video": runs the export with a progress bar and a cancel button, then shows a short wordless-first banner. Used by the songs list and the player. */
export function useVideoSave(beforeStart?: () => void) {
  const { rtl } = useLang();
  const [progress, setProgress] = useState<number | null>(null); // null = idle
  const [result, setResult] = useState<VideoResult | null>(null);
  const cancelled = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const start = useCallback(async (song: Song) => {
    if (progress !== null) return;
    beforeStart?.();
    cancelled.current = false;
    setResult(null);
    setProgress(0);
    void activateKeepAwakeAsync('video-save');
    const engine = getEngine();
    await engine.init();
    const r = await saveSongVideo(engine, getStage(song.stageId), song, { onProgress: setProgress, shouldCancel: () => cancelled.current });
    void deactivateKeepAwake('video-save');
    setProgress(null);
    setResult(r === 'cancelled' ? null : r);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setResult(null), 4000);
  }, [progress, beforeStart]);

  const row = rtl ? 'row-reverse' : 'row';
  const ui = progress !== null ? (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={[styles.card, { flexDirection: row }]}>
        <Icon name="film" size={34} color={COLORS.text} />
        <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <View style={[styles.fill, { width: `${Math.max(3, Math.round(progress * 100))}%`, alignSelf: rtl ? 'flex-end' : 'flex-start' }]} />
        </View>
        <IconButton icon="close" size={56} label={t('video.cancel')} onPress={() => { cancelled.current = true; }} />
      </View>
    </View>
  ) : result ? (
    <View style={styles.wrap} pointerEvents="none">
      <View style={[styles.card, { flexDirection: row, backgroundColor: result === 'saved' ? COLORS.ok : COLORS.danger }]}>
        <Icon name={result === 'saved' ? 'check' : 'full'} size={30} color={result === 'saved' ? '#10282A' : COLORS.sky} />
        <Text style={[styles.text, { color: result === 'saved' ? '#10282A' : COLORS.sky }]}>{t(result === 'saved' ? 'video.saved' : result === 'storage' ? 'songs.storageFull' : 'songs.exportError')}</Text>
      </View>
    </View>
  ) : null;
  return { start, saving: progress !== null, available: videoAvailable(), ui };
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 24, alignItems: 'center' },
  card: { alignItems: 'center', gap: 14, backgroundColor: COLORS.panel, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 16, minWidth: 320, maxWidth: 560, borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)' },
  track: { flex: 1, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  fill: { height: 14, borderRadius: 7, backgroundColor: COLORS.glow },
  text: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
});
