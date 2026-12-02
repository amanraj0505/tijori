import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import * as session from '@/services/session';
import { PinPad, Text } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { color } from '@/ui/tokens';
import { PIN_LENGTH } from './pin';
import { afterUnlock } from './unlock';

export function PinUnlockView({ onDisabled }: { onDisabled: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(pin: string) {
    setBusy(true);
    try {
      await session.unlockWithPin(pin);
      setValue('');
      await afterUnlock();
    } catch (e) {
      haptic.error();
      setValue('');
      const code = (e as { code?: string }).code;
      if (code === 'PIN_DISABLED') {
        setError(s.pin.disabled);
        onDisabled();
      } else if (code === 'AUTH_FAILED') {
        setError(s.pin.wrong(session.pinRemainingTries()));
      } else {
        setError("Couldn't open the vault. Try again.");
      }
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text variant="heading" center>
        {s.pin.enterTitle}
      </Text>
      <PinPad
        length={PIN_LENGTH}
        filled={value.length}
        error={!!error && value.length === 0}
        disabled={busy}
        onBackspace={() => setValue(v => v.slice(0, -1))}
        onDigit={d => {
          if (busy || value.length >= PIN_LENGTH) {
            return;
          }
          const next = value + d;
          setValue(next);
          if (next.length === PIN_LENGTH) {
            submit(next);
          }
        }}
      />
      <Text variant="label" color={error ? color.alert : color.muted} center accessibilityLiveRegion="polite" style={styles.msg}>
        {error ?? ' '}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 20, alignItems: 'center' }, msg: { minHeight: 18 } });
