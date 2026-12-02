import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useSession } from '@/app/stores';
import { checkStrength } from '@/features/generator/strength';
import { scoreCaption } from '@/features/generator/generator';
import * as session from '@/services/session';
import { holdRecoveryKey } from '@/services/transient';
import { Button, Input, ProgressSteps, Screen, StrengthBar, Text } from '@/ui/components';
import { color } from '@/ui/tokens';

export function CreatePasswordScreen({ navigation, route }: ScreenProps<'CreatePassword'>) {
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setOnboarding = useSession(st => st.setOnboarding);
  const strength = useMemo(() => checkStrength(pw), [pw]);
  const matches = pw.length > 0 && pw === confirm;
  const ok = strength.score >= 3 && matches;

  const feedback = !pw
    ? ''
    : strength.score < 3
      ? strength.warning || strength.suggestion || s.create.weak
      : scoreCaption(strength.score);

  async function onContinue() {
    if (!ok || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setOnboarding(true); // keep onboarding on screen once the vault unlocks
    try {
      const { recoveryKey } = await session.createVault(pw);
      holdRecoveryKey(recoveryKey.groups);
      recoveryKey.bytes.fill(0);
      setPw('');
      setConfirm('');
      navigation.replace('RecoveryKey', { mode: 'onboarding' });
    } catch {
      setOnboarding(false);
      setError("Couldn't create the vault. Try again.");
      setBusy(false);
    }
  }

  if (busy) {
    return (
      <Screen>
        <View style={styles.top}>
          <ProgressSteps total={4} current={2} />
        </View>
        <View style={styles.securing}>
          <ActivityIndicator color={color.brass} size="large" />
          <Text variant="heading" center>
            {s.create.securingTitle}
          </Text>
          <Text variant="body" center>
            {s.create.securingBody}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      footer={<Button testID="create-continue" title={s.create.continue} disabled={!ok} loading={busy} onPress={onContinue} />}
    >
      <View style={styles.top}>
        <ProgressSteps total={4} current={1} />
      </View>
      <Text variant="display" style={styles.title}>
        {s.create.title}
      </Text>
      <Text variant="body" style={styles.body}>
        {s.create.body}
      </Text>
      {route.params?.restore ? (
        <Text variant="label" color={color.brass} style={styles.body}>
          {s.backup.restoreNext}
        </Text>
      ) : null}
      <View style={styles.fields}>
        <Input testID="create-pw" label={s.create.password} secret value={pw} onChangeText={setPw} autoFocus />
        <StrengthBar score={pw ? Math.max(strength.score, 0) : 0} caption={feedback || undefined} />
        <Input
          testID="create-confirm"
          label={s.create.confirm}
          secret
          value={confirm}
          onChangeText={setConfirm}
          error={confirm.length > 0 && confirm.length >= pw.length && !matches ? s.create.mismatch : error}
          onSubmitEditing={onContinue}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 16, paddingBottom: 24 },
  title: { marginBottom: 10 },
  body: { marginBottom: 20 },
  fields: { gap: 16 },
  securing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingBottom: 80 },
});
