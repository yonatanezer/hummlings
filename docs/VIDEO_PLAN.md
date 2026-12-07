# Stage video saved to the phone gallery (plan, not built yet)

Owner request (2026-11-24): a saved song should be available as a **video of the stage** (the singers performing, with the song's sound) in the device's camera gallery. Chosen option: "video of the stage".

## What exists today
- A song is a recorded timeline (`core/timeline.ts`). `core/render.ts` renders its audio offline; `app/exportSong.ts` writes a 48 kHz WAV and shares it or copies it into a folder the person picks.
- The stage is drawn by `drawScene(Skia, canvas, input)` from plain data (`SceneInput`: layout, stage, placed singers, beat, timeMs, mouths/poses...). It runs off-screen in the build scripts, so it can draw any frame without the UI.
- No video encoder and no media-library module is installed. There is no `ios/` folder, so only Android can be built and tested here today.

## Design
1. **Frames**: for a song of N seconds at 30 fps, build a `SceneInput` per frame from the timeline (which singers stand where, the beat, the clock), draw it into a Skia off-screen surface of 960 x 432 (landscape, even sizes for H.264) and read the pixels (`readPixels`, RGBA).
2. **Sound**: reuse `renderSong` (same code as the WAV export) so the video sounds exactly like playback.
3. **Encoder** (new native piece, Android first): a small local Expo module `hummlings-video` in Kotlin: `MediaCodec` H.264 from the frames and AAC from the WAV, muxed with `MediaMuxer` into an MP4. JS sends frames in chunks (files in the cache) so memory stays flat; the module reports progress.
4. **Gallery**: the module inserts the finished MP4 into `MediaStore.Video` (relative path `Movies/Hummlings`). On Android 10+ that needs no storage permission. iOS later: `AVAssetWriter` plus `PHPhotoLibrary` (needs `NSPhotoLibraryAddUsageDescription`).
5. **UI**: a "save video" action next to the existing share/save buttons in the songs list, with a progress bar, a cancel button and a toast when it is in the gallery. Wordless (icons), like the rest of the app. Limit the length (for example 3 minutes) so encoding stays under a minute or two.

## Open points to settle while building
- Frame rate and size versus encode time on the A54 (start 30 fps, 960 x 432).
- Whether the stage draws the same scenery at that size or a simpler background (speed).
- Android-only first, iOS module after an `ios/` build exists.

## Done when
- A recorded song becomes an MP4 that shows up in the phone's gallery app, plays with the right sound in sync with the singers, on the Samsung A54.
- Unit tests cover the pure parts (frame times, timeline to scene input, chunking); the encoder is verified on the phone.
