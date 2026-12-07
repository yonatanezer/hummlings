import { requireOptionalNativeModule } from 'expo-modules-core';

/** Native encoder (Android): RGBA frames + a 16-bit mono WAV in, an MP4 in the gallery (Movies/Hummlings) out. */
interface HummlingsVideoNative {
  begin(width: number, height: number, fps: number, wavPath: string): Promise<void>;
  addFrame(rgba: Uint8Array): void; // synchronous
  finish(displayName: string): Promise<string>;
  cancel(): Promise<void>;
}

export const HummlingsVideo: HummlingsVideoNative | null = requireOptionalNativeModule<HummlingsVideoNative>('HummlingsVideo');
