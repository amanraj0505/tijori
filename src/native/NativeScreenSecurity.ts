import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Default true. Ignored (stays secure) in release builds. */
  setSecure(enabled: boolean): Promise<void>;
  /** ms since boot (SystemClock.elapsedRealtime). */
  getElapsedRealtime(): Promise<number>;
  /** elapsedRealtime when the activity last paused, or -1. Recorded natively so it holds while JS is paused. */
  getLastBackgroundAt(): Promise<number>;
  /** elapsedRealtime of the last ACTION_SCREEN_OFF seen by this process, or -1. */
  getLastScreenOffAt(): Promise<number>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('ScreenSecurity');
