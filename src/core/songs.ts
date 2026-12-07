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

/**
 * The song as a drawing: a line of 12 heights (0..1) that belongs to this secret alone (the same every time, different for every world and every secret).
 * Its character follows the mood: calm and lullaby lines move in small steps, rhythmic ones jump, magical ones fall like a cascade.
 */
export function songLine(stageId: string, index: number): number[] {
  'worklet';
  let seed = 17 + index * 131;
  for (let i = 0; i < stageId.length; i++) seed = (seed * 31 + stageId.charCodeAt(i)) % 100003;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // small enough to stay exact in a double
  rnd(); rnd();
  const mood = songByIndex(index).mood, n = 12, out: number[] = [];
  let v = 0.35 + rnd() * 0.3;
  for (let i = 0; i < n; i++) {
    if (mood === 'rhythmic') v = i % 2 ? 0.2 + rnd() * 0.25 : 0.6 + rnd() * 0.35;
    else if (mood === 'magical') v = i % 4 === 0 ? 0.8 + rnd() * 0.2 : Math.max(0.05, v - 0.18 - rnd() * 0.1);
    else if (mood === 'lullaby') v = 0.5 + 0.38 * Math.sin((i / (n - 1)) * Math.PI * 2 + index) + (rnd() - 0.5) * 0.08;
    else if (mood === 'calm') v = Math.min(0.9, Math.max(0.1, v + (rnd() - 0.5) * 0.22));
    else v = 0.5 + 0.3 * Math.sin(i * (0.7 + index * 0.23) + index * 1.9) + (rnd() - 0.5) * 0.35; // bright: a lively wave, its own speed for every secret
    out.push(Math.min(1, Math.max(0, v)));
  }
  return out;
}

/**
 * "My song": the child's own version of a secret that was already found. Exactly four singers are on stage, three of them belong to the secret,
 * and the fourth is another singer of the same group as the one it replaces. Returns the secret and the new singer (null: no such band on stage).
 */
export function songVariant(stage: Stage, discovered: readonly string[], spots: readonly (string | null)[]): { comboId: string; creatureId: string } | null {
  const on = spots.filter((x): x is string => !!x);
  if (on.length !== 4) return null;
  const layerOf = (id: string) => stage.creatures.find((c) => c.id === id)?.layer;
  if (stage.combos.some((c) => c.creatureIds.every((id) => on.includes(id)))) return null; // a real secret, not a version of one
  for (const combo of stage.combos) {
    if (!discovered.includes(combo.id)) continue;
    const missing = combo.creatureIds.filter((id) => !on.includes(id)), extra = on.filter((id) => !(combo.creatureIds as readonly string[]).includes(id));
    if (missing.length === 1 && extra.length === 1 && layerOf(missing[0]!) === layerOf(extra[0]!)) return { comboId: combo.id, creatureId: extra[0]! };
  }
  return null;
}
