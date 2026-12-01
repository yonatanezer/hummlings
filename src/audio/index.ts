import type { AudioEngine } from '../core/engine';

let engine: AudioEngine | null = null;

/** One engine for the app. Devices and the browser use react-native-audio-api (on the Web Audio API in the browser); tests use the mock directly. */
export function getEngine(): AudioEngine {
  if (!engine) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded lazily
    const { NativeEngine } = require('./native') as typeof import('./native');
    engine = new NativeEngine();
  }
  return engine;
}
