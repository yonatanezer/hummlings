/**
 * The identity of a secret song (a combo): every one of a world's eight secrets has its own symbol, colour and mood.
 * Pure data, no UI: the scene draws the symbol (ui/draw/songart.ts), the level shows it next to the "how close" lamps, the book shows it on the card.
 * The moods of secrets 5-8 match their bonus loops (core/patterns.ts: calm, rhythmic, magical, lullaby); the first four are bright.
 */
import type { Stage } from './types';

export type SongSymbol = 'star' | 'heart' | 'drop' | 'leaf' | 'cloud' | 'bolt' | 'spark' | 'moon';
export type SongMood = 'bright' | 'calm' | 'rhythmic' | 'magical' | 'lullaby';
export interface SongIdentity { index: number; symbol: SongSymbol; color: string; mood: SongMood }

const TABLE: readonly { symbol: SongSymbol; color: string; mood: SongMood }[] = [
  { symbol: 'star', color: '#FFD84D', mood: 'bright' },
  { symbol: 'heart', color: '#FF7A9C', mood: 'bright' },
  { symbol: 'drop', color: '#5CC8FF', mood: 'bright' },
  { symbol: 'leaf', color: '#7BE07B', mood: 'bright' },
  { symbol: 'cloud', color: '#BFE6FF', mood: 'calm' },
  { symbol: 'bolt', color: '#FF9A3D', mood: 'rhythmic' },
  { symbol: 'spark', color: '#D58CFF', mood: 'magical' },
  { symbol: 'moon', color: '#9FB4FF', mood: 'lullaby' },
];

export const songByIndex = (index: number): SongIdentity => {
  'worklet';
  const i = ((Math.floor(index) % TABLE.length) + TABLE.length) % TABLE.length;
  return { index: i, ...TABLE[i]! };
};
/** The identity of one of this world's secrets (the first one when the id is unknown). */
export const songIdentity = (stage: Stage, comboId: string): SongIdentity => {
  'worklet';
  return songByIndex(Math.max(0, stage.combos.findIndex((c) => c.id === comboId)));
};

/**
 * "How close": one lamp per group (drums, bass, melody, voice), lit when the secret's singer of that group stands on the stage.
 * A wrong singer of the right group does not light its lamp: the child sees which group still has to be searched.
 */
export function songProximity(stage: Stage, comboIndex: number, spots: readonly (string | null)[]): boolean[] {
  const combo = stage.combos[comboIndex] ?? stage.combos[0]!;
  return combo.creatureIds.map((id) => spots.includes(id));
}
