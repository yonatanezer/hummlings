# Concert: one act, one page (option A of the gameplay plan, 2026-12-17)

**Goal (Yonatan, 2026-12-17):** make Humlings "more of a game, more flowing": levels today are tutorial-like tasks. **Status:** core rules + tests only (`src/core/concert.ts`, `tests/concert.test.ts`). No UI, no audio, not wired in.

## The act
One song plays without stopping (a world's song, 32 bars = ~83 s at 92 BPM). The stage keeps asking for things; the child answers with the gestures they already know (drop a singer, tap to mute). A crowd-energy meter (0-100) is the stake.
- **Requests**: `enter(layer)` "we need drums now" (hit if that layer is audible at the deadline), `rest(layer)` "the bass rests" (hit if silent), `full` the closing climax (all four layers). A request is only opened when the stage does NOT already satisfy it: no free hits. One open request per layer.
- **Energy**: start 50; hit +7 (+1 per hit already in the streak, max +4); miss -18 and streak resets; -6 per bar while the stage is silent (not during the 2 intro bars). 0 = the crowd leaves = **lost, retry the act**. End of act with energy > 0 = **won**; stars by final energy: 3 at >= 80, 2 at >= 55, else 1.
- **Escalation** (phases): bars 2-11 windows of 3 bars, a request every 3; bars 12-21 windows of 2, every 2; bars 22-29 windows of 2, a request every bar (they overlap); the last request is the `full` climax.
- **No help ladder inside an act** (the old hints are tutorial tools). A first-time hint line can come from level 1 of the old tutorial, which stays as the onboarding.
- Deterministic by seed (bots can play it); numbers are all in `POND_ACT` (one config, easy to tune).

## What the numbers do (200 simulated acts per row; "answer rate" = how often a bar boundary is answered correctly)
| answer rate | lost | 1* | 2* | 3* |
|---|---|---|---|---|
| 100% | 0% | 0 | 0 | 100% |
| 90% | 4.5% | 0.5 | 6.5 | 88.5% |
| 80% | 17.5% | 10.5 | 18 | 54% |
| 70% | 45% | 15 | 17.5 | 22.5% |
| 50% | 91% | 6.5 | 2.5 | 0 |
| idle | 100% (before the middle of the act) | | | |
A child who only stacks layers and never mutes cannot reach 3 stars. For small children a `lenient` spec (missLoss 12, silentDrain 3) is a one-line change; not decided.

## Not decided (Yonatan / after a playable act)
Does it feel like a game and not stress? (the whole point of stage 3: his 5 minutes on one pond act). Visual language of requests (lamp over the layer's group in the tray, no text); what the crowd looks like; whether secrets (the 8 combos) become bonus requests; coin sink; how acts replace or sit after the tutorial levels; a kids-lenient mode.

## Proof so far
`npx vitest run tests/concert.test.ts`: 8 tests (determinism, perfect listener wins 3* in 20 seeds with 0 misses, idle loses early, stacker never gets 3*, more answers = more stars, no request is opened already satisfied, windows/gaps shrink, audible layers read from a real stage). Bot table: `scripts/out/concert-dist.ts` (not committed: ignored folder).
