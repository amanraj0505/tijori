import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { Fingerprint, Lock } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useSession } from '@/app/stores';
import * as session from '@/services/session';
import { Button, Logo, Screen, Text, Wordmark } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { color, tintBg } from '@/ui/tokens';
import { PasswordUnlockForm } from './PasswordUnlockForm';
import { PinUnlockView } from './PinUnlockView';
import { afterUnlock } from './unlock';

export function lockCaption(reason: session.LockReason, prefs: { autoLockSeconds: number; passwordReauthDays: number } | null): string {
  switch (reason) {
    case 'screenOff':
      return s.lock.reasons.screenOff;
    case 'background':
      return s.lock.reasons.background(prefs?.autoLockSeconds ?? 30);
    case 'reauthDays':
      return s.lock.reasons.reauthDays(prefs?.passwordReauthDays ?? 7);
    case 'reboot':
      return s.lock.reasons.reboot;
    case 'keyInvalidated':
      return s.lock.reasons.keyInvalidated;
    default:
      return s.lock.reasons.cold;
  }
}

export function LockScreen({ navigation }: ScreenProps<'Lock'>) {
  const { lockReason, prefs } = useSession();
  const [block, setBlock] = useState<session.BiometricBlock | null>(null);
  const [pinOk, setPinOk] = useState(false);
  const [mode, setMode] = useState<'auto' | 'pin' | 'password'>('auto');
  const prompting = useRef(false);
  const dismissed = useRef(false);

  const refreshBlock = useCallback(async () => {
    const b = await session.biometricBlock();
    setPinOk((await session.pinBlock()) === 'none');
    setBlock(b);
    if (b === 'reauthDays' || b === 'reboot') {
      session.setLockReason(b === 'reboot' ? 'reboot' : 'reauthDays');
    }
    return b;
  }, []);

  const prompt = useCallback(async () => {
    if (prompting.current || AppState.currentState !== 'active') {
      return;
    }
    prompting.current = true;
    try {
      await session.unlockWithBiometric();
      await afterUnlock();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'CANCELLED') {
        dismissed.current = true;
      } else if (code === 'KEY_INVALIDATED') {
        haptic.error();
        await refreshBlock();
      } else if (code === 'LOCKOUT' || code === 'LOCKOUT_PERMANENT') {
        dismissed.current = true;
      }
    } finally {
      prompting.current = false;
    }
  }, [refreshBlock]);

  useEffect(() => {
    refreshBlock().then(b => {
      if (b === 'none') {
        prompt();
      }
    });
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') {
        refreshBlock().then(b => {
          if (b === 'none' && !dismissed.current) {
            prompt();
          }
        });
      } else {
        dismissed.current = false;
      }
    });
    return () => sub.remove();
  }, [prompt, refreshBlock]);

  const caption = lockCaption(lockReason, prefs);
  // Priority: fingerprint → PIN → master password. The user can always step down.
  const view: 'bio' | 'pin' | 'password' =
    mode === 'password' ? 'password' : mode === 'pin' && pinOk ? 'pin' : block === 'none' ? 'bio' : pinOk ? 'pin' : 'password';
  const bioAllowed = view === 'bio';

  return (
    <Screen
      scroll={view === 'password'}
      footer={
        bioAllowed ? (
          <View style={styles.footer}>
            {pinOk ? <Button testID="use-pin" variant="secondary" title={s.pin.usePin} onPress={() => setMode('pin')} /> : null}
            <Button testID="use-master-password" variant={pinOk ? 'link' : 'secondary'} title={s.lock.usePassword} onPress={() => navigation.navigate('PasswordUnlock', { mode: 'password' })} />
            <Caption text={caption} />
          </View>
        ) : view === 'pin' ? (
          <View style={styles.footer}>
            <Button testID="use-master-password" variant="link" title={s.lock.usePassword} onPress={() => setMode('password')} />
            <Caption text={caption} />
          </View>
        ) : undefined
      }
    >
      <View style={styles.brand}>
        <Logo size={56} />
        <Wordmark large />
      </View>
      {block === null ? null : bioAllowed ? (
        <View style={styles.center}>
          <View style={styles.halo2}>
            <View style={styles.halo1}>
              <Pressable testID="fingerprint-unlock" accessibilityRole="button" accessibilityLabel={s.lock.touch} onPress={() => {
                dismissed.current = false;
                prompt();
              }} style={({ pressed }) => [styles.ring, pressed && { opacity: 0.85 }]}>
                <Fingerprint size={60} color={color.brass} strokeWidth={1.75} />
              </Pressable>
            </View>
          </View>
          <Text variant="heading" center>
            {s.lock.touch}
          </Text>
          <Text variant="label" center>
            {s.lock.touchBody}
          </Text>
        </View>
      ) : view === 'pin' ? (
        <PinUnlockView onDisabled={() => setPinOk(false)} />
      ) : (
        <View style={styles.form}>
          <Text variant="heading">{s.lock.passwordTitle}</Text>
          <PasswordUnlockForm mode="password" onSwitchMode={() => navigation.navigate('PasswordUnlock', { mode: 'recovery' })} />
          <Caption text={caption} />
        </View>
      )}
    </Screen>
  );
}

function Caption({ text }: { text: string }) {
  return (
    <View style={styles.caption} accessible accessibilityLabel={text}>
      <Lock size={14} color={color.muted} strokeWidth={1.75} />
      <Text variant="label">{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: 10, paddingTop: 48, paddingBottom: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 24 },
  halo2: { padding: 16, borderRadius: 999, backgroundColor: tintBg(color.brass, 0.04), marginBottom: 18 },
  halo1: { padding: 14, borderRadius: 999, backgroundColor: tintBg(color.brass, 0.08) },
  ring: {
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 2,
    borderColor: color.brass,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { gap: 14 },
  form: { gap: 16, paddingTop: 8 },
  caption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
