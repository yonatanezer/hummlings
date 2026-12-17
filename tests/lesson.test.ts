import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/content';
import { computeLayout } from '../src/core/layout';
import { GestureTracker, type World } from '../src/core/gestures';
import { setLevel5Combo, level5Cue, level5Ghosts, level5Missing, level5Plan, level5Step, slotScrollTarget, findBandSpots, findGhostSpots, selectLevel, kindOf, WORLD_LEVELS, findPickable, findLit, findWrong, findIsSearch, findIsFix, findIsInvite, findRetarget, findComboIndex, inviteCandidates, level5Subs, helpTier, helpIdleMs, starsByHelp, lessonFinishMs, level4Band, level4Cue, level4Step, LEVEL4_SPOTS, levelMapStates, worldStart, hasLesson, LEVEL3_SPOTS, level3Band, level3Cue, level3Step, levelBand, LEVEL2_SPOTS, level2Band, level2Cue, level2Step, lessonPickable, lessonSteps, levelKey, nextLevel, LESSON_STEPS, lessonCanPick, lessonCue, lessonDirection, lessonLit, lessonScrollTarget, lessonStep, lessonTotalCoins } from '../src/core/lesson';

const stage = STAGES[0]!;
const first = (layer: string) => stage.creatures.find((c) => c.layer === layer)!.id;
const spots = (...ids: string[]): (string | null)[] => { const a: (string | null)[] = Array(6).fill(null); ids.forEach((id, i) => { a[i + 1] = id; }); return a; };
const phone = () => computeLayout(844, 390, undefined, 8, 60); // a phone held sideways: the menu holds about 11 of the 24 singers

describe('lesson: the step is how many groups, in order, already have a singer on stage', () => {
  it('starts at the drums and ends after the voice', () => {
    expect(lessonStep(stage, spots())).toBe(0);
    expect(lessonStep(stage, spots(first('drums')))).toBe(1);
    expect(lessonStep(stage, spots(first('drums'), first('bass')))).toBe(2);
    expect(lessonStep(stage, spots(first('drums'), first('bass'), first('melody')))).toBe(3);
    expect(lessonStep(stage, spots(first('drums'), first('bass'), first('melody'), first('voice')))).toBe(LESSON_STEPS);
  });
  it('a later group does not count before the earlier ones are in', () => {
    expect(lessonStep(stage, spots(first('bass')))).toBe(0);
    expect(lessonStep(stage, spots(first('drums'), first('melody')))).toBe(1);
  });
  it('lights one group at a time, none when finished', () => {
    expect([0, 1, 2, 3].map(lessonLit)).toEqual(['drums', 'bass', 'melody', 'voice']);
    expect(lessonLit(4)).toBeNull();
  });
  it('only singers of the lit group can be picked', () => {
    expect(lessonCanPick(stage, 0, first('drums'))).toBe(true);
    expect(lessonCanPick(stage, 0, first('bass'))).toBe(false);
    expect(lessonCanPick(stage, 2, first('melody'))).toBe(true);
    expect(lessonCanPick(stage, 4, first('voice'))).toBe(false);
  });
  it('pays a coin per singer and a bonus for finishing', () => {
    expect(lessonTotalCoins()).toBe(10);
  });
});

describe('lesson: which worlds', () => {
  it('every world has five levels, and every level names a real combo and a valid set of missing singers', () => {
    for (const id of ['pond', 'fair', 'clouds', 'neon', 'frost']) {
      expect(hasLesson(id), id).toBe(true);
      expect(WORLD_LEVELS[id], id).toHaveLength(5);
      const stage = STAGES.find((s) => s.id === id)!;
      for (const [i, d] of WORLD_LEVELS[id]!.entries()) {
        if (!d.find) continue;
        expect(stage.combos[d.find.combo], `${id} level ${i + 1}`).toBeDefined();
        expect(d.find.missing.length, `${id} level ${i + 1}`).toBeGreaterThan(0);
        expect(d.find.missing.length, `${id} level ${i + 1}`).toBeLessThanOrEqual(d.find.invite ? 4 : 3); // an invitation starts from an empty stage
      }
    }
  });
});

describe('lesson: the hand and the menu', () => {
  const l = phone();
  it('drags the first group at once (it is on screen)', () => {
    const cue = lessonCue(stage, l, 0, spots(), 0)!;
    expect(cue.kind).toBe('drag');
    expect(stage.creatures[cue.slot]!.layer).toBe('drums');
    expect(spots()[cue.spot]).toBeNull();
  });
  it('sends the menu towards a group that is out of sight, then drags once it is on screen', () => {
    const s3 = spots(first('drums'), first('bass'));
    expect(lessonDirection(stage, l, 0, 'melody')).toBe(1);
    expect(lessonCue(stage, l, 0, s3, 2)).toMatchObject({ kind: 'swipe', dir: 1 });
    const target = lessonScrollTarget(stage, l, 0, 'melody');
    expect(target).not.toBeNull();
    expect(target!).toBeGreaterThan(0);
    expect(target!).toBeLessThanOrEqual(l.scrollMax);
    const cue = lessonCue(stage, l, target!, s3, 2)!;
    expect(cue.kind).toBe('drag');
    expect(stage.creatures[cue.slot]!.layer).toBe('melody');
  });
  it('points back to the left when the menu was slid too far', () => {
    expect(lessonDirection(stage, l, l.scrollMax, 'drums')).toBe(-1);
    expect(lessonCue(stage, l, l.scrollMax, spots(), 0)).toMatchObject({ kind: 'swipe', dir: -1 });
    expect(lessonScrollTarget(stage, l, l.scrollMax, 'drums')).toBe(0);
  });
  it('no hand once the lesson is finished', () => {
    expect(lessonCue(stage, l, 0, spots(), 4)).toBeNull();
  });
});

describe('lesson: the gesture layer', () => {
  const l = phone();
  const world = (step: number, onStage: (string | null)[] = spots(), scrollX = 0): World => ({
    layout: l, scrollX, trayIds: stage.creatures.map((c) => c.id), onStage,
    canPick: (id) => lessonCanPick(stage, step, id), locked: true,
  });
  const slotPoint = (i: number, scrollX = 0) => ({ x: l.slotPos[i]!.x - scrollX, y: l.slotPos[i]!.y - l.size * 0.2 });

  it('picks up a singer of the lit group', () => {
    const t = new GestureTracker();
    const p = slotPoint(0);
    t.start(1, p, 0, world(0));
    const evs = t.move(1, { x: p.x, y: p.y - 60 }, 50, world(0));
    expect(evs[0]).toMatchObject({ type: 'pickup', creatureId: stage.creatures[0]!.id });
  });
  it('does not pick up a dark group: a drag on it only slides the menu', () => {
    const t = new GestureTracker();
    const bass = stage.creatures.findIndex((c) => c.layer === 'bass');
    const p = slotPoint(bass);
    t.start(1, p, 0, world(0));
    const evs = t.move(1, { x: p.x - 80, y: p.y }, 50, world(0));
    expect(evs.some((e) => e.type === 'pickup')).toBe(false);
    expect(evs[0]).toMatchObject({ type: 'scroll' });
  });
  it('a tap on a dark singer does nothing', () => {
    const t = new GestureTracker();
    const bass = stage.creatures.findIndex((c) => c.layer === 'bass');
    const p = slotPoint(bass);
    t.start(1, p, 0, world(0));
    expect(t.end(1, p, 50, world(0))).toEqual([]);
  });
  it('cannot tuck the menu away or touch a singer on stage', () => {
    const t = new GestureTracker();
    const p = slotPoint(20);
    t.start(1, p, 0, world(0));
    expect(t.move(1, { x: p.x, y: p.y + 70 }, 50, world(0)).some((e) => e.type === 'trayHide')).toBe(false);
    const t2 = new GestureTracker();
    const on = spots(first('drums'));
    const sp = { x: l.spots[1]!.x, y: l.spots[1]!.y - l.size * 0.4 };
    t2.start(2, sp, 0, world(1, on));
    const evs = [...t2.move(2, { x: sp.x + 60, y: sp.y }, 50, world(1, on)), ...t2.end(2, { x: sp.x + 60, y: sp.y }, 80, world(1, on))];
    expect(evs.some((e) => e.type === 'pickup' || e.type === 'remove' || e.type === 'tap' || e.type === 'longPress')).toBe(false);
  });
});

describe('level 2: my band', () => {
  const l = phone();
  const band = level2Band(stage);
  const onStage = (...ids: string[]): (string | null)[] => { const a: (string | null)[] = Array(6).fill(null); ids.forEach((id, i) => { a[LEVEL2_SPOTS[i] ?? i + 1] = id; }); return a; };
  it('is the first singer of the drums, bass and melody groups', () => {
    expect(band.map((id) => stage.creatures.find((c) => c.id === id)!.layer)).toEqual(['drums', 'bass', 'melody']);
  });
  it('goes silence, wake, choose, done', () => {
    const three = onStage(...band);
    expect(level2Step(three, {}, false)).toBe(0);
    expect(level2Step(three, { [band[0]!]: true }, true)).toBe(1);
    expect(level2Step(three, {}, true)).toBe(2); // woken again
    expect(level2Step(onStage(...band, first('voice')), {}, true)).toBe(3);
    expect(level2Step(onStage(...band, first('voice')), {}, false)).toBe(0); // a fourth singer alone does not skip the taps
  });
  it('shows a tap on the singer to silence, then on the silenced one, then a drag', () => {
    const three = onStage(...band);
    expect(level2Cue(stage, l, 0, three, {}, 0)).toMatchObject({ kind: 'tap', spot: LEVEL2_SPOTS[0] });
    expect(level2Cue(stage, l, 0, three, { [band[1]!]: true }, 1)).toMatchObject({ kind: 'tap', spot: LEVEL2_SPOTS[1] });
    const drag = level2Cue(stage, l, 0, three, {}, 2)!;
    expect(drag.kind).toBe('drag');
    expect(three.includes(stage.creatures[drag.slot]!.id)).toBe(false);
    expect(three[drag.spot]).toBeNull();
    expect(level2Cue(stage, l, 0, onStage(...band, first('voice')), {}, 3)).toBeNull();
  });
  it('the menu is dark until the third step, then anything can be picked', () => {
    for (const step of [0, 1]) expect(lessonPickable(2, stage, step, first('voice'))).toBe(false);
    expect(lessonPickable(2, stage, 2, first('voice'))).toBe(true);
    expect(lessonPickable(2, stage, 2, first('drums'))).toBe(true);
  });
  it('knows which level comes next and what it pays', () => {
    expect(levelKey('pond', 1)).toBe('pond');
    expect(levelKey('pond', 2)).toBe('pond:2');
    expect(nextLevel('pond', [])).toBe(1);
    expect(nextLevel('pond', ['pond'])).toBe(2);
    expect(nextLevel('pond', ['pond', 'pond:2'])).toBe(3);
    expect(nextLevel('pond', ['pond', 'pond:2', 'pond:3'])).toBe(4);
    expect(nextLevel('pond', ['pond', 'pond:2', 'pond:3', 'pond:4'])).toBe(5);
    expect(nextLevel('pond', ['pond', 'pond:2', 'pond:3', 'pond:4', 'pond:5'])).toBeNull();
    expect(nextLevel('clouds', [])).toBe(1);
    expect([lessonSteps(1), lessonSteps(2), lessonSteps(3), lessonSteps(4)]).toEqual([4, 3, 3, 3]);
    expect(lessonSteps(5)).toBe(3);
    expect(lessonTotalCoins(2)).toBe(8);
  });
  it('a singer on stage can only be tapped: no dragging it off, no long press', () => {
    const w: World = { layout: l, scrollX: 0, trayIds: stage.creatures.map((c) => c.id), onStage: onStage(...band), canPick: () => false, tapOnly: true, noHide: true };
    const t = new GestureTracker();
    const sp = { x: l.spots[LEVEL2_SPOTS[0]!]!.x, y: l.spots[LEVEL2_SPOTS[0]!]!.y - l.size * 0.4 };
    t.start(1, sp, 0, w);
    expect(t.move(1, { x: sp.x + 60, y: sp.y + 40 }, 40, w)).toEqual([]);
    expect(t.end(1, { x: sp.x + 60, y: sp.y + 40 }, 80, w)).toEqual([{ type: 'tap', creatureId: band[0] }]);
    const t2 = new GestureTracker();
    t2.start(2, sp, 0, w);
    expect(t2.tick(5000, w)).toEqual([]);
  });
  it('the menu cannot be tucked away and a dark singer only slides it', () => {
    const w: World = { layout: l, scrollX: 0, trayIds: stage.creatures.map((c) => c.id), onStage: onStage(...band), canPick: () => false, tapOnly: true, noHide: true };
    const t = new GestureTracker();
    const p = { x: l.slotPos[3]!.x, y: l.slotPos[3]!.y - l.size * 0.2 };
    t.start(1, p, 0, w);
    const evs = t.move(1, { x: p.x, y: p.y + 70 }, 50, w);
    expect(evs.some((e) => e.type === 'trayHide' || e.type === 'pickup')).toBe(false);
  });
});

describe('level 3: volume', () => {
  const l = phone();
  const band = level3Band(stage);
  const four = (): (string | null)[] => { const a: (string | null)[] = Array(6).fill(null); band.forEach((id, i) => { a[LEVEL3_SPOTS[i]!] = id; }); return a; };
  it('is one singer of every group, on spots 1 to 4', () => {
    expect(band.map((id) => stage.creatures.find((c) => c.id === id)!.layer)).toEqual(['drums', 'bass', 'melody', 'voice']);
    expect(levelBand(3, stage)).toEqual({ ids: band, spots: LEVEL3_SPOTS });
    expect(levelBand(2, stage)!.ids).toHaveLength(3);
    expect(levelBand(1, stage)).toBeNull();
  });
  it('goes lower, raise, star, done', () => {
    const spots = four();
    expect(level3Step(spots, {}, null, false)).toBe(0);
    expect(level3Step(spots, { [band[0]!]: 0.3 }, null, true)).toBe(1); // lowered, not raised yet
    expect(level3Step(spots, { [band[0]!]: 0.8 }, null, true)).toBe(2); // raised again
    expect(level3Step(spots, {}, band[0]!, true)).toBe(3); // the star is on
    expect(level3Step(spots, { [band[0]!]: 0.3 }, band[0]!, false)).toBe(0); // never quiet enough: no skipping
  });
  it('holds first, slides the slider down then up once it is open, then taps the star', () => {
    const spots = four();
    expect(level3Cue(stage, spots, {}, null, 0)).toMatchObject({ kind: 'hold', spot: LEVEL3_SPOTS[0], dir: 1 });
    expect(level3Cue(stage, spots, {}, { spot: 1 }, 0)).toMatchObject({ kind: 'slide', spot: 1, dir: 1 });
    expect(level3Cue(stage, spots, { [band[2]!]: 0.2 }, null, 1)).toMatchObject({ kind: 'hold', spot: LEVEL3_SPOTS[2], dir: -1 });
    expect(level3Cue(stage, spots, { [band[2]!]: 0.2 }, { spot: 3 }, 1)).toMatchObject({ kind: 'slide', dir: -1 });
    expect(level3Cue(stage, spots, {}, { spot: 1 }, 2)).toMatchObject({ kind: 'solo', spot: 1 });
    expect(level3Cue(stage, spots, {}, null, 3)).toBeNull();
  });
  it('pays like the others and nothing can be picked from the menu', () => {
    expect(lessonSteps(3)).toBe(3);
    expect(lessonTotalCoins(3)).toBe(9);
    for (const step of [0, 1, 2]) expect(lessonPickable(3, stage, step, first('voice'))).toBe(false);
  });
  it('a singer on stage can only be held: a tap or a drag does nothing, a long press opens the slider', () => {
    const w: World = { layout: l, scrollX: 0, trayIds: stage.creatures.map((c) => c.id), onStage: four(), canPick: () => false, holdOnly: true, noHide: true };
    const sp = { x: l.spots[LEVEL3_SPOTS[0]!]!.x, y: l.spots[LEVEL3_SPOTS[0]!]!.y - l.size * 0.4 };
    const t = new GestureTracker();
    t.start(1, sp, 0, w);
    expect(t.end(1, sp, 60, w)).toEqual([]);
    const t2 = new GestureTracker();
    t2.start(2, sp, 0, w);
    expect(t2.move(2, { x: sp.x + 60, y: sp.y + 40 }, 40, w)).toEqual([]);
    const t3 = new GestureTracker();
    t3.start(3, sp, 0, w);
    expect(t3.tick(5000, w)).toEqual([{ type: 'longPress', creatureId: band[0] }]);
  });
});

describe('level map', () => {
  it('shows finished circles, the one that waits and the ones not open yet', () => {
    expect(levelMapStates('pond', []).map((x) => x.state)).toEqual(['current', 'locked', 'locked', 'locked', 'locked']);
    expect(levelMapStates('pond', ['pond']).map((x) => x.state)).toEqual(['done', 'current', 'locked', 'locked', 'locked']);
    expect(levelMapStates('pond', ['pond', 'pond:2', 'pond:3', 'pond:4', 'pond:5']).map((x) => x.state)).toEqual(['done', 'done', 'done', 'done', 'done']);
    expect(levelMapStates('pond', ['pond:2']).map((x) => x.state)).toEqual(['current', 'done', 'current', 'locked', 'locked']); // an older save: the order is only a guide
  });
  it('a new player goes straight into level 1, everyone else sees the map, other worlds have none', () => {
    expect(worldStart('pond', [])).toBe('play');
    expect(worldStart('pond', ['pond'])).toBe('map');
    expect(worldStart('pond', ['pond:3'])).toBe('map');
    expect(worldStart('fair', [])).toBeNull(); // the fair's levels open after the pond's five
    expect(worldStart('fair', ['pond'])).toBeNull();
    expect(worldStart('fair', ['pond', 'pond:2', 'pond:3', 'pond:4', 'pond:5'])).toBe('play');
    expect(worldStart('fair', ['pond:5', 'fair'])).toBe('map');
    expect(worldStart('clouds', ['pond:5'])).toBe('play');
  });
});

describe('level 4: swap', () => {
  const l = phone();
  const band = level4Band(stage);
  const full = (): (string | null)[] => { const a: (string | null)[] = Array(6).fill(null); band.forEach((id, i) => { a[LEVEL4_SPOTS[i]!] = id; }); return a; };
  it('is a full stage of six different singers, all four groups among them', () => {
    expect(new Set(band).size).toBe(6);
    expect(new Set(band.map((id) => stage.creatures.find((c) => c.id === id)!.layer))).toEqual(new Set(['drums', 'bass', 'melody', 'voice']));
    expect(levelBand(4, stage)).toEqual({ ids: band, spots: LEVEL4_SPOTS });
  });
  it('counts swaps up to three', () => {
    expect([0, 1, 2, 3, 4].map(level4Step)).toEqual([0, 1, 2, 3, 3]);
    expect(lessonTotalCoins(4)).toBe(9);
  });
  it('carries a free singer onto a different singer on stage each time, then stops', () => {
    const spots = full();
    const a = level4Cue(stage, l, 0, spots, 0)!, b = level4Cue(stage, l, 0, spots, 1)!;
    expect(a.kind).toBe('drag');
    expect(spots[a.spot]).not.toBeNull();
    expect(spots.includes(stage.creatures[a.slot]!.id)).toBe(false);
    expect(b.spot).not.toBe(a.spot);
    expect(level4Cue(stage, l, 0, spots, 3)).toBeNull();
  });
  it('everything can be picked from the menu', () => {
    for (const step of [0, 1, 2]) expect(lessonPickable(4, stage, step, first('voice'))).toBe(true);
  });
});

describe('level 5: the first secret combo', () => {
  const l = phone();
  const plan = level5Plan(stage);
  const onStage = (...ids: string[]): (string | null)[] => { const a: (string | null)[] = Array(6).fill(null); ids.forEach((id, i) => { a[findBandSpots()[i] ?? findGhostSpots()[i - 2]!] = id; }); return a; };
  it('is the first combo of the world: two singers play, two are missing', () => {
    expect(plan.comboId).toBe(stage.combos[1]!.id);
    expect(plan.band).toHaveLength(2);
    expect(plan.needed).toHaveLength(2);
    expect([...plan.band, ...plan.needed].sort()).toEqual([...stage.combos[1]!.creatureIds].sort());
    setLevel5Combo(3);
    expect(level5Plan(stage).comboId).toBe(stage.combos[3]!.id);
    setLevel5Combo(1);
    expect(levelBand(5, stage)).toEqual({ ids: plan.band, spots: findBandSpots() });
  });
  it('shows the missing singers as silhouettes on their places until they are on stage', () => {
    expect(level5Ghosts(stage, onStage(...plan.band)).map((g) => g.spot)).toEqual(findGhostSpots());
    expect(level5Missing(stage, onStage(...plan.band, plan.needed[0]!))).toEqual([plan.needed[1]]);
    expect(level5Ghosts(stage, onStage(...plan.band, ...plan.needed))).toEqual([]);
  });
  it('goes one, two, then found', () => {
    expect(level5Step(stage, onStage(...plan.band), false)).toBe(0);
    expect(level5Step(stage, onStage(...plan.band, plan.needed[0]!), false)).toBe(1);
    expect(level5Step(stage, onStage(...plan.band, ...plan.needed), false)).toBe(2);
    expect(level5Step(stage, onStage(...plan.band, ...plan.needed), true)).toBe(3);
  });
  it('only the two missing singers can be picked up', () => {
    for (const id of plan.needed) expect(lessonPickable(5, stage, 0, id)).toBe(true);
    expect(lessonPickable(5, stage, 0, first('voice') === plan.needed[1] ? first('drums') : first('voice'))).toBe(false);
  });
  it('carries the next missing singer to its silhouette, slides the menu when it is out of sight, then waits', () => {
    const spots = onStage(...plan.band);
    const cue = level5Cue(stage, l, 0, spots)!;
    if (cue.kind === 'drag') expect(stage.creatures[cue.slot]!.id).toBe(plan.needed[0]);
    else {
      expect(cue.kind).toBe('swipe');
      expect(stage.creatures[cue.slot]!.id).toBe(plan.needed[0]);
      const target = slotScrollTarget(l, 0, cue.slot)!;
      expect(target).toBeGreaterThan(0);
      expect(level5Cue(stage, l, target, spots)).toMatchObject({ kind: 'drag', slot: cue.slot, spot: findGhostSpots()[0] });
    }
    expect(level5Cue(stage, l, 0, onStage(...plan.band, ...plan.needed))).toBeNull();
  });
  it('waits longer for the success card after a combo', () => {
    expect(lessonFinishMs(5)).toBeGreaterThan(lessonFinishMs(4));
  });
});

describe('the fair: five find levels with fewer and fewer clues', () => {
  const fair = STAGES.find((s) => s.id === 'fair')!;
  const layerOf = (id: string) => fair.creatures.find((c) => c.id === id)!.layer;
  const at = (n: number) => { selectLevel('fair', n as 1); return level5Plan(fair); };
  it('every level is a find level of its own secret, one new singer at a time harder', () => {
    expect(WORLD_LEVELS.fair).toHaveLength(5);
    const ids = [1, 2, 3, 4, 5].map((n) => { expect(kindOf('fair', n as 1)).toBe(5); return at(n).comboId; });
    expect(new Set(ids).size).toBe(4); // level 4 is an invitation: it starts at the first bright song, like level 1
    expect([1, 2, 3, 4, 5].map((n) => (at(n), lessonSteps(n as 1, 'fair')))).toEqual([2, 2, 2, 5, 3]);
    expect(lessonTotalCoins(5, 'fair')).toBe(3 + 8);
  });
  it('the band plays on spots 1.. and the clues stand right after it', () => {
    at(5);
    expect(findBandSpots()).toEqual([1, 2]);
    expect(findGhostSpots()).toEqual([3, 4]);
    at(1);
    expect(findBandSpots()).toEqual([1, 2, 3]);
    expect(findGhostSpots()).toEqual([4]);
    expect(levelBand(5, fair)!.ids).toHaveLength(3);
  });
  it('pond level 5 keeps its two missing singers on spots 3 and 4', () => {
    selectLevel('pond', 5);
    expect(findBandSpots()).toEqual([1, 2]);
    expect(findGhostSpots()).toEqual([3, 4]);
  });
  it('level 1 only lets the missing singer be picked; level 2 lets the whole group be tried; level 3 the whole menu', () => {
    const p1 = at(1);
    expect(fair.creatures.filter((c) => findPickable(fair, c.id)).map((c) => c.id)).toEqual(p1.needed);
    const p2 = at(2);
    const pick2 = fair.creatures.filter((c) => findPickable(fair, c.id));
    expect(pick2).toHaveLength(6);
    expect(new Set(pick2.map((c) => c.layer)).size).toBe(1);
    expect(pick2.map((c) => c.id)).toContain(p2.needed[0]);
    at(5);
    expect(fair.creatures.every((c) => findPickable(fair, c.id))).toBe(true);
    expect(findLit(fair, Array(6).fill(null))).toBeUndefined();
    expect(findIsSearch()).toBe(true);
    at(1);
    expect(findIsSearch()).toBe(false);
  });
  it('a singer from outside the combo is wrong, the right ones are not', () => {
    const p = at(2);
    const wrong = fair.creatures.find((c) => c.layer === layerOf(p.needed[0]!) && c.id !== p.needed[0])!;
    expect(findWrong(fair, wrong.id)).toBe(true);
    expect(findWrong(fair, p.needed[0]!)).toBe(false);
    expect(findWrong(fair, p.band[0]!)).toBe(false);
  });
  it('help tier 2 makes only the right singers shine', () => {
    const p = at(5);
    const spots: (string | null)[] = Array(6).fill(null);
    expect(findLit(fair, spots, 2)).toEqual(p.needed);
    spots[4] = p.needed[0]!;
    expect(findLit(fair, spots, 2)).toEqual([p.needed[1]]);
  });
  it('the help ladder climbs with idle time or with wrong tries, and the stars fall with it', () => {
    expect(helpTier(0, 0, 100)).toBe(0);
    expect(helpTier(0, 3, 100)).toBe(1);
    expect(helpTier(0, 10, 100)).toBe(3);
  });
  it('the first help never comes before one full loop of the song has been heard', () => {
    for (const bpm of [84, 88, 92, 100, 112]) {
      const loopMs = (4 * 4 * 60000) / bpm;
      const [t1, t2, t3] = helpIdleMs(bpm);
      expect(t1).toBeGreaterThanOrEqual(loopMs + 3000 - 1);
      expect(t1).toBeGreaterThanOrEqual(8000);
      expect(helpTier(t1 - 1, 0, bpm)).toBe(0);
      expect(helpTier(t1, 0, bpm)).toBe(1);
      expect(helpTier(t2, 0, bpm)).toBe(2);
      expect(helpTier(t3, 0, bpm)).toBe(3);
    }
    expect(helpIdleMs(92, 4, true)[0]).toBe(8000); // an invitation starts on an empty stage: 8 s
    expect([0, 1, 2, 3].map(starsByHelp)).toEqual([3, 2, 2, 1]);
  });
  it('the level order of the first world is unchanged', () => {
    expect([1, 2, 3, 4, 5].map((n) => kindOf('pond', n as 1))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('stars are kept per level', () => {
  it('the map shows what was earned, and 3 for levels finished before stars were saved', async () => {
    const { levelMapStars, bestStars } = await import('../src/core/lesson');
    expect(levelMapStars('fair', { 'fair:2': 1, 'fair:3': 2 })).toEqual([3, 1, 2, 3, 3]);
    expect(levelMapStars('pond', {})).toEqual([3, 3, 3, 3, 3]);
    expect(bestStars(undefined, 2)).toBe(2);
    expect(bestStars(3, 1)).toBe(3); // replaying with help never lowers the best
    expect(bestStars(1, 2)).toBe(2);
  });
  it('progress keeps valid stars only', async () => {
    const { parseProgress, defaultProgress } = await import('../src/core/progress');
    expect(defaultProgress().lessonStars).toEqual({});
    expect(parseProgress({ lessonStars: { 'fair:2': 1, 'fair:3': 7, 'fair:4': 'x', 'fair:5': 2.9 } }).lessonStars).toEqual({ 'fair:2': 1, 'fair:5': 2 });
    expect(parseProgress({ lessonStars: [1, 2] }).lessonStars).toEqual({});
    expect(parseProgress(null).lessonStars).toEqual({});
  });
});

describe('lesson: "fix the song" levels', () => {
  const fixes = Object.entries(WORLD_LEVELS).flatMap(([w, ls]) => ls.map((d, i) => ({ w, level: (i + 1) as 1 | 2 | 3 | 4 | 5, d })).filter((x) => x.d.find?.fix));
  it('exist in every later world, in the middle and at the end', () => {
    for (const w of ['fair', 'clouds', 'neon', 'frost']) expect(fixes.filter((f) => f.w === w).map((f) => f.level)).toEqual([3, 5]);
  });
  it('start with a full band that is not a secret yet, wrong singers of the same group on the missing places', () => {
    for (const f of fixes) {
      const st = STAGES.find((s) => s.id === f.w)!;
      selectLevel(f.w, f.level);
      expect(findIsFix()).toBe(true);
      const plan = level5Plan(st), subs = level5Subs(st), band = levelBand(5, st)!;
      expect(subs).toHaveLength(plan.needed.length);
      expect(band.ids).toHaveLength(4);
      expect(new Set(band.ids).size).toBe(4);
      expect(band.spots).toEqual([1, 2, 3, 4]);
      subs.forEach((id, i) => { expect(st.creatures.find((c) => c.id === id)!.layer).toBe(st.creatures.find((c) => c.id === plan.needed[i])!.layer); expect(plan.needed).not.toContain(id); expect(findWrong(st, id)).toBe(true); });
      const on = new Set(band.ids);
      expect(st.combos.some((c) => c.creatureIds.every((x) => on.has(x)))).toBe(false); // not a secret before the child fixes it
      expect(level5Missing(st, band.ids)).toEqual(plan.needed);
      expect(level5Ghosts(st, band.ids)).toEqual([]);
      expect(findPickable(st, plan.needed[0]!)).toBe(true);
    }
  });
});

describe('lesson: invitation levels (more than one right answer)', () => {
  const fair = STAGES.find((s) => s.id === 'fair')!, neon = STAGES.find((s) => s.id === 'neon')!;
  const on = (...ids: string[]): (string | null)[] => { const a: (string | null)[] = Array(6).fill(null); ids.forEach((id, i) => { a[i] = id; }); return a; };
  it('level 4 of every later world is one: the stage starts empty and the whole menu is open', () => {
    for (const w of ['fair', 'clouds', 'neon', 'frost']) {
      const st = STAGES.find((s) => s.id === w)!;
      selectLevel(w, 4);
      expect(findIsInvite()).toBe(true);
      expect(levelBand(5, st)!.ids).toEqual([]);
      expect(st.creatures.every((c) => findPickable(st, c.id))).toBe(true);
      expect(findIsSearch()).toBe(true);
    }
  });
  it('accepts the four bright songs, or all eight', () => {
    selectLevel('fair', 4);
    expect(inviteCandidates(fair)).toEqual([0, 1, 2, 3]);
    selectLevel('neon', 4);
    expect(inviteCandidates(neon)).toHaveLength(8);
    selectLevel('fair', 1);
    expect(inviteCandidates(fair)).toEqual([]);
  });
  it('follows the secret the child is closest to, and finishes with whichever is completed', () => {
    selectLevel('fair', 4);
    expect(findComboIndex()).toBe(0);
    const c2 = fair.combos[2]!.creatureIds, own = c2.filter((id) => !fair.combos[0]!.creatureIds.includes(id) && !fair.combos[1]!.creatureIds.includes(id));
    expect(own.length).toBeGreaterThan(0); // a singer that belongs to the third bright song only
    findRetarget(fair, on(own[0]!));
    expect(findComboIndex()).toBe(2);
    expect(findWrong(fair, own[0]!)).toBe(false);
    expect(level5Plan(fair).comboId).toBe(fair.combos[2]!.id);
    findRetarget(fair, on(...c2));
    expect(level5Step(fair, on(...c2), false)).toBe(4);
    expect(level5Step(fair, on(...c2), true)).toBe(5);
    expect(lessonSteps(4, 'fair')).toBe(5);
  });
  it('a level that is not an invitation keeps its own secret', () => {
    selectLevel('fair', 2);
    const before = findComboIndex();
    findRetarget(fair, on(...fair.combos[0]!.creatureIds));
    expect(findComboIndex()).toBe(before);
  });
});
