import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import * as session from '@/services/session';
import { Button, PinPad, ProgressSteps, Screen, Text } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { useToast } from '@/ui/toastStore';
import { color } from '@/ui/tokens';
import { BackHeader } from '../settings/Header';
import { finishOnboarding } from '../onboarding/finish';
import { PIN_LENGTH, isWeakPin } from './pin';

/** Enter + confirm a 6-digit PIN, then wrap VK into the PIN slot. */
export function SetPinScreen({ navigation, route }: ScreenProps<'SetPin'>) {
  const mode = route.params.mode;
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const showMessage = useToast(st => st.showMessage);

  async function complete(pin: string) {
    if (first === null) {
      if (isWeakPin(pin)) {
        haptic.error();
        setError(s.pin.weak);
        setValue('');
        return;
      }
      setFirst(pin);
      setValue('');
      setError(null);
      return;
    }
    if (pin !== first) {
      haptic.error();
      setError(s.pin.mismatch);
      setFirst(null);
      setValue('');
      return;
    }
    setBusy(true);
    try {
      await session.enablePin(pin);
      haptic.light();
      setFirst(null);
      setValue('');
      if (mode === 'onboarding') {
        await finishOnboarding();
      } else {
        showMessage(s.pin.enabled);
        navigation.goBack();
      }
    } catch {
      setError("Couldn't turn on PIN unlock. Try again.");
      setFirst(null);
      setValue('');
      setBusy(false);
    }
  }

  function onDigit(d: string) {
    if (busy || value.length >= PIN_LENGTH) {
      return;
    }
    const next = value + d;
    setValue(next);
    if (next.length === PIN_LENGTH) {
      setTimeout(() => complete(next), 120);
    }
  }

  return (
    <Screen
      scroll
      footer={mode === 'onboarding' ? <Button variant="link" title={s.fingerprint.skip} onPress={() => finishOnboarding()} disabled={busy} /> : undefined}
    >
      {mode === 'onboarding' ? (
        <View style={styles.top}>
          <ProgressSteps total={4} current={4} />
        </View>
      ) : (
        <BackHeader title="" />
      )}
      <Text variant="title" style={styles.title}>
        {first === null ? s.pin.setTitle : s.pin.confirmTitle}
      </Text>
      <Text variant="body" style={styles.body}>
        {s.pin.setBody}
      </Text>
      <PinPad length={PIN_LENGTH} filled={value.length} onDigit={onDigit} onBackspace={() => setValue(v => v.slice(0, -1))} error={!!error} disabled={busy} />
      {error ? (
        <Text variant="label" color={color.alert} center style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 16, paddingBottom: 24 },
  title: { marginBottom: 8 },
  body: { marginBottom: 28 },
  error: { marginTop: 18 },
});
