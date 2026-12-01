import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/content';
import { songByIndex, songIdentity, songLine, songProximity, songVariant } from '../src/core/songs';
import { parseProgress } from '../src/core/progress';

describe('secret songs: identity', () => {
  it('the eight secrets of a world have eight different symbols and colours', () => {
    for (const st of STAGES) {
      const ids = st.combos.map((c) => songIdentity(st, c.id));
      expect(new Set(ids.map((s) => s.symbol)).size).toBe(8);
      expect(new Set(ids.map((s) => s.color)).size).toBe(8);
    }
  });
  it('the last four carry the mood of their bonus loop', () => {
    expect([4, 5, 6, 7].map((i) => songByIndex(i).mood)).toEqual(['calm', 'rhythmic', 'magical', 'lullaby']);
    expect(songByIndex(0).mood).toBe('bright');
  });
});

describe('secret songs: how close', () => {
  const st = STAGES[0]!, combo = st.combos[2]!;
  const spots = (...ids: string[]) => [null, ...ids, null, null, null, null, null].slice(0, 6);
  it('one lamp per group, lit only by the right singer of that group', () => {
    expect(songProximity(st, 2, spots())).toEqual([false, false, false, false]);
    expect(songProximity(st, 2, spots(combo.creatureIds[1], combo.creatureIds[3]))).toEqual([false, true, false, true]);
    expect(songProximity(st, 2, spots(...combo.creatureIds))).toEqual([true, true, true, true]);
  });
  it('a wrong singer of the right group lights nothing', () => {
    const drums = st.creatures.find((c) => c.layer === 'drums' && c.id !== combo.creatureIds[0])!;
    expect(songProximity(st, 2, spots(drums.id))).toEqual([false, false, false, false]);
  });
});

describe('secret songs: the song as a drawing', () => {
  it('every secret of every world has its own line, the same every time', () => {
    const all = STAGES.flatMap((st) => st.combos.map((_, i) => songLine(st.id, i).join()));
    expect(new Set(all).size).toBe(all.length);
    expect(songLine('pond', 3)).toEqual(songLine('pond', 3));
    for (const st of STAGES) for (let i = 0; i < 8; i++) { const l = songLine(st.id, i); expect(l).toHaveLength(12); expect(l.every((v) => v >= 0 && v <= 1)).toBe(true); }
  });
});

describe('secret songs: my song', () => {
  const st = STAGES[0]!, combo = st.combos[1]!;
  const layer = (id: string) => st.creatures.find((c) => c.id === id)!.layer;
  const other = st.creatures.find((c) => c.layer === layer(combo.creatureIds[2]) && !st.combos.some((k) => k.creatureIds.includes(c.id)))
    ?? st.creatures.find((c) => c.layer === layer(combo.creatureIds[2]) && c.id !== combo.creatureIds[2])!;
  const band = [combo.creatureIds[0], combo.creatureIds[1], other.id, combo.creatureIds[3]];
  it('a found secret with one singer swapped for another of the same group is a personal version', () => {
    expect(songVariant(st, [combo.id], [null, ...band, null])).toEqual({ comboId: combo.id, creatureId: other.id });
  });
  it('not before the secret was found, not the secret itself, not with a fifth singer, not with a singer of another group', () => {
    expect(songVariant(st, [], [null, ...band, null])).toBeNull();
    expect(songVariant(st, [combo.id], [null, ...combo.creatureIds, null])).toBeNull();
    const fifth = st.creatures.find((c) => !band.includes(c.id))!.id;
    expect(songVariant(st, [combo.id], [fifth, ...band, null])).toBeNull();
    const wrongGroup = st.creatures.find((c) => c.layer !== layer(combo.creatureIds[2]) && !combo.creatureIds.includes(c.id))!.id;
    expect(songVariant(st, [combo.id], [null, combo.creatureIds[0], combo.creatureIds[1], wrongGroup, combo.creatureIds[3], null])).toBeNull();
  });
  it('the saved versions survive loading, and an old save simply has none', () => {
    expect(parseProgress({}).songVariants).toEqual({});
    expect(parseProgress({ songVariants: { a: 'b', c: 3 } }).songVariants).toEqual({ a: 'b' });
  });
});
