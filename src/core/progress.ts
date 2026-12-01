import { isLang, type Lang } from './langs';
import type { Song } from './timeline';
import { TUNING } from './tuning';

export interface Progress {
  version: 1;
  discoveredCombos: string[]; // stable combo ids
  songs: Song[];
  unlocked: boolean; // cached entitlement
  settings: Settings;
  firstDropDone: boolean;
  goals: string[]; // earned stickers, `${stageId}:${goal}`
  helpSeen: boolean; // the how-to-play guide was opened at least once
  coachMoreDone: boolean; // three singers were on stage at once (the hand stops asking for more)
  coachTapDone: boolean; // a singer was tapped once (the hand stops showing the tap)
  coachHoldDone: boolean; // a singer was held once (the volume slider opened)
  coachRecordDone: boolean; // a recording was started once
  lessonsDone: string[]; // worlds whose first lesson (level 1) was finished or skipped
  coins: number; // earned in levels
  songVariants: Record<string, string>; // "my song": for a found secret, the singer the child put in place of one of its four (combo id -> creature id)
  lessonStars: Record<string, number>; // the best stars (1-3) earned in a finished level, by level key (levels finished before this was saved count as 3)
}

export interface Settings {
  musicVolume: number; // 0..1
  haptics: boolean;
  reduceMotion: boolean; // forced on; otherwise follows system
  introSound: boolean; // the notes of the opening (off: it opens silently)
  language: 'system' | Lang;
}

export const defaultProgress = (): Progress => ({
  version: 1,
  discoveredCombos: [],
  songs: [],
  unlocked: false,
  settings: { musicVolume: 0.8, haptics: true, reduceMotion: false, introSound: true, language: 'system' },
  firstDropDone: false,
  goals: [],
  helpSeen: false,
  coachMoreDone: false,
  coachTapDone: false,
  coachHoldDone: false,
  coachRecordDone: false,
  lessonsDone: [],
  coins: 0,
  lessonStars: {},
  songVariants: {},
});

/** Tolerant loader: unknown / corrupt data becomes defaults, known fields are kept. */
export function parseProgress(raw: unknown): Progress {
  const d = defaultProgress();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<Progress>;
  const s = (r.settings ?? {}) as Partial<Settings>;
  return {
    version: 1,
    discoveredCombos: Array.isArray(r.discoveredCombos) ? r.discoveredCombos.filter((x) => typeof x === 'string') : [],
    songs: Array.isArray(r.songs) ? (r.songs.filter((x) => x && typeof x === 'object' && typeof (x as Song).id === 'string') as Song[]).slice(0, TUNING.maxSongs) : [],
    unlocked: r.unlocked === true,
    settings: {
      musicVolume: typeof s.musicVolume === 'number' ? Math.min(1, Math.max(0, s.musicVolume)) : d.settings.musicVolume,
      haptics: s.haptics !== false,
      reduceMotion: s.reduceMotion === true,
      introSound: s.introSound !== false,
      language: isLang(s.language) ? s.language : 'system',
    },
    firstDropDone: r.firstDropDone === true,
    goals: Array.isArray(r.goals) ? r.goals.filter((x) => typeof x === 'string') : [],
    helpSeen: r.helpSeen === true,
    coachMoreDone: r.coachMoreDone === true,
    coachTapDone: r.coachTapDone === true,
    coachHoldDone: r.coachHoldDone === true,
    coachRecordDone: r.coachRecordDone === true,
    lessonsDone: Array.isArray(r.lessonsDone) ? r.lessonsDone.filter((x) => typeof x === 'string') : [],
    coins: typeof r.coins === 'number' && Number.isFinite(r.coins) ? Math.max(0, Math.floor(r.coins)) : 0,
    songVariants: r.songVariants && typeof r.songVariants === 'object' && !Array.isArray(r.songVariants)
      ? Object.fromEntries(Object.entries(r.songVariants).filter(([, v]) => typeof v === 'string'))
      : {},
    lessonStars: r.lessonStars && typeof r.lessonStars === 'object' && !Array.isArray(r.lessonStars)
      ? Object.fromEntries(Object.entries(r.lessonStars).filter(([, v]) => typeof v === 'number' && v >= 1 && v <= 3).map(([k, v]) => [k, Math.floor(v)]))
      : {},
  };
}

export const canRecordMore = (p: Progress): boolean => p.songs.length < TUNING.maxSongs;
