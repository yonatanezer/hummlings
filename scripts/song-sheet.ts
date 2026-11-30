// Look sheet of the secret-song art: badges, the "how close" meter, the found banner, the five moods, the book cards. Run: npx tsx scripts/song-sheet.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import { computeLayout } from '../src/core/layout';
import { songByIndex, songLine } from '../src/core/songs';
import { drawSongBadge, drawSongBanner, drawSongCritter, drawSongCritters, drawSongHatch, drawSongLandmarks, drawSongLine, drawSongMeter, drawSongMood } from '../src/ui/draw/songart';
import { drawComboCard } from '../src/ui/draw/comboCard';
import { drawScenery } from '../src/ui/draw/scenery';
import { gradientPaint, rect } from '../src/ui/draw/common';
import { loadStages } from './qa-lib';
import { renderPng } from './render-lib';

(async () => {
  const l = computeLayout(844, 390, undefined, 8, 60), st = loadStages().find((s) => s.id === 'pond')!;
  const W = 844 * 2, H = 390 * 5 + 200;
  const png = await renderPng(W, H, (sk, c) => {
    c.drawRect(rect(0, 0, W, H), gradientPaint(sk, 0, 0, 0, H, ['#141038', '#0A0822']));
    for (let i = 0; i < 8; i++) { const s = songByIndex(i); drawSongBadge(sk, c, s.symbol, s.color, 110 + i * 200, 80, 60, 1); }
    // meters: 0, 2 and 4 lamps
    [[false, false, false, false], [true, false, true, false], [true, true, true, true]].forEach((lamps, k) => {
      c.save(); c.translate(k % 2 ? 844 : 0, 160 + Math.floor(k / 2) * 70); const s = songByIndex(k * 3 + 1);
      drawSongMeter(sk, c, l, s.symbol, s.color, lamps, 40, 1000, 0, true); c.restore();
    });
    // moods over the pond scenery, with the banner
    ['bright', 'calm', 'rhythmic', 'magical', 'lullaby'].forEach((mood, k) => {
      const s = songByIndex(k === 0 ? 0 : k + 3);
      c.save(); c.translate((k % 2) * 844, 320 + Math.floor(k / 2) * 390); c.clipRect(rect(0, 0, 844, 390), 1, true);
      c.drawRect(rect(0, 0, 844, 390), gradientPaint(sk, 0, 0, 0, 390, [st.palette.sky, st.palette.floor]));
      drawScenery(sk, c, st.id, l, st.palette, 2000, 'all');
      drawSongMood(sk, c, l, mood, s.color, 2300, 2.3, 1, false);
      drawSongBanner(sk, c, l, s.symbol, s.color, 2);
      c.restore();
    });
    // the creatures: one per secret, a hatch moment, the row on the map
    for (let i = 0; i < 8; i++) { const sg = songByIndex(i); drawSongCritter(sk, c, sg.symbol, sg.color, 60 + i * 95, 320 + 2 * 390 + 330, 30, i % 2 ? 0.6 : 0, 1, i === 3); }
    c.save(); c.translate(844, 320 + 2 * 390 + 190); drawSongHatch(sk, c, l, 'heart', '#FF7A9C', 8.5, 16, false); c.restore();
    c.save(); c.translate(0, 320 + 3 * 390 - 20); drawSongCritters(sk, c, 844, 390, 5000, [0, 1, 4, 7].map((i) => songByIndex(i)), 0, false); c.restore();
    // the eight drawings of the pond, one of them half drawn
    for (let i = 0; i < 8; i++) { const sg = songByIndex(i); drawSongLine(sk, c, songLine('pond', i), sg.color, 30 + (i % 4) * 415, H - 190 + Math.floor(i / 4) * 95, 370, 70, i === 5 ? 0.55 : 1, 1, 4); }
    // the world with all eight songs found: one landmark each (the shooting star and the flash are caught mid-way)
    c.save(); c.translate(0, H - 195 - 390 * 0 - 0); c.restore();
    c.save(); c.translate(0, 320 + 3 * 390 + 20); c.clipRect(rect(0, 0, 844, 390), 1, true);
    c.drawRect(rect(0, 0, 844, 390), gradientPaint(sk, 0, 0, 0, 390, [st.palette.sky, st.palette.floor]));
    drawScenery(sk, c, st.id, l, st.palette, 2000, 'all'); drawSongLandmarks(sk, c, 'pond', l, [0, 1, 2, 3, 4, 5, 6, 7], 1000, false); c.restore();
    // book cards: found and not found
    [true, false].forEach((found, k) => { c.save(); c.translate(844 + 40 + k * 380, 320 + 2 * 390 + 60); drawComboCard(sk, c, st, st.combos[6 + k]!, 340, 130, found, [], found ? st.creatures.find((q) => !(st.combos[6]!.creatureIds as readonly string[]).includes(q.id))!.id : undefined); c.restore(); });
  });
  mkdirSync('scripts/out', { recursive: true });
  writeFileSync('scripts/out/song-sheet.png', png);
  console.log('ok');
})();
