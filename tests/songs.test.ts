import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/content';
import { songByIndex, songIdentity, songProximity } from '../src/core/songs';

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
