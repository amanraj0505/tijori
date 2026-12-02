/**
 * Auto-lock triggers (spec §7.5): screen off → now; background → after prefs.autoLockSeconds,
 * measured with native SystemClock.elapsedRealtime timestamps so it holds while JS is paused.
 */
import { AppState, NativeEventEmitter, type AppStateStatus, type EmitterSubscription } from 'react-native';
import NativeScreenSecurity from '@/native/NativeScreenSecurity';
import * as session from './session';

let unlockedAtElapsed = 0;
let suppressDepth = 0;
let ignoreBefore = 0;
let started = false;
let subs: Array<{ remove(): void }> = [];

async function elapsed(): Promise<number> {
  return NativeScreenSecurity.getElapsedRealtime();
}

/** Call right after a successful unlock. */
export async function markUnlocked(): Promise<void> {
  unlockedAtElapsed = await elapsed();
}

/**
 * System UI we open on purpose (SAF picker, biometric enrolment prompt) pauses the activity.
 * Those pauses must not count as "backgrounded".
 */
export async function withoutAutoLock<T>(fn: () => Promise<T>): Promise<T> {
  suppressDepth++;
  try {
    return await fn();
  } finally {
    suppressDepth--;
    ignoreBefore = await elapsed();
  }
}

async function onActive(): Promise<void> {
  if (!session.isUnlocked()) {
    return;
  }
  const [nowE, bgAt, offAt] = await Promise.all([
    elapsed(),
    NativeScreenSecurity.getLastBackgroundAt(),
    NativeScreenSecurity.getLastScreenOffAt(),
  ]);
  if (offAt > unlockedAtElapsed) {
    session.lock('screenOff');
    return;
  }
  if (suppressDepth > 0 || bgAt <= Math.max(unlockedAtElapsed, ignoreBefore)) {
    return;
  }
  const limit = (session.snapshot().prefs?.autoLockSeconds ?? 30) * 1000;
  if (nowE - bgAt >= limit) {
    session.lock('background');
  }
}

function onChange(state: AppStateStatus): void {
  if (state === 'active') {
    onActive().catch(() => session.lock('background'));
  } else if (state === 'background' && session.isUnlocked() && suppressDepth === 0) {
    if ((session.snapshot().prefs?.autoLockSeconds ?? 30) === 0) {
      session.lock('background');
    }
  }
}

export function startAutoLock(): void {
  if (started) {
    return;
  }
  started = true;
  subs.push(AppState.addEventListener('change', onChange));
  const emitter = new NativeEventEmitter(NativeScreenSecurity as never);
  const s: EmitterSubscription = emitter.addListener('screenOff', () => {
    if (session.isUnlocked()) {
      session.lock('screenOff');
    }
  });
  subs.push(s);
}

export function stopAutoLock(): void {
  subs.forEach(s => s.remove());
  subs = [];
  started = false;
}
