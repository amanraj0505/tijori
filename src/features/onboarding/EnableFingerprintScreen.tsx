import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Fingerprint } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { withoutAutoLock } from '@/services/autoLock';
import * as session from '@/services/session';
import { Button, ProgressSteps, Screen, Text } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { color } from '@/ui/tokens';
import { finishOnboarding } from './finish';

export function EnableFingerprintScreen({ navigation }: ScreenProps<'EnableFingerprint'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      await withoutAutoLock(() => session.enableBiometric());
      haptic.light();
      await finishOnboarding();
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === 'CANCELLED' ? null : "Couldn't turn on fingerprint unlock. You can do it later in Settings.");
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button variant="link" title={s.fingerprint.skip} onPress={() => finishOnboarding()} disabled={busy} />}>
      <View style={styles.top}>
        <ProgressSteps total={4} current={4} />
      </View>
      <View style={styles.center}>
        <Pressable
          testID="enable-fingerprint"
          accessibilityRole="button"
          accessibilityLabel={s.fingerprint.enable}
          onPress={enable}
          disabled={busy}
          style={({ pressed }) => [styles.ring, pressed && { opacity: 0.8 }]}
        >
          <Fingerprint size={60} color={color.brass} strokeWidth={1.75} />
        </Pressable>
        <Text variant="title" center>
          {s.fingerprint.title}
        </Text>
        <Text variant="body" center>
          {s.fingerprint.body}
        </Text>
        {error ? (
          <Text variant="label" color={color.alert} center>
            {error}
          </Text>
        ) : null}
        <Button title={s.fingerprint.enable} onPress={enable} loading={busy} style={styles.cta} />
        <Button testID="use-pin-instead" variant="secondary" title={s.pin.useInstead} onPress={() => navigation.replace('SetPin', { mode: 'onboarding' })} disabled={busy} style={styles.cta} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  ring: {
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 2,
    borderColor: color.brass,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  cta: { alignSelf: 'stretch', marginTop: 8 },
});
