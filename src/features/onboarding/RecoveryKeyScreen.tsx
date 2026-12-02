import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { groupMatches } from '@/core/crypto/recoveryKey';
import * as session from '@/services/session';
import { clearRecoveryKey, peekRecoveryKey } from '@/services/transient';
import { Banner, Button, Checkbox, Input, ProgressSteps, Screen, Text } from '@/ui/components';
import { useToast } from '@/ui/toastStore';
import { color, radius } from '@/ui/tokens';

/** Shows the key once. No copy button — on purpose (spec §6.7 #3). */
export function RecoveryKeyScreen({ navigation, route }: ScreenProps<'RecoveryKey'>) {
  const mode = route.params?.mode ?? 'onboarding';
  const [checked, setChecked] = useState(false);
  const groups = peekRecoveryKey();

  useEffect(() => {
    if (!groups) {
      navigation.goBack();
    }
  }, [groups, navigation]);
  if (!groups) {
    return null;
  }

  return (
    <Screen
      scroll
      footer={
        <Button
          testID="recovery-continue"
          title={s.common.continue}
          disabled={!checked}
          onPress={() => navigation.navigate('RecoveryConfirm', { mode })}
        />
      }
    >
      <View style={styles.top}>{mode === 'onboarding' ? <ProgressSteps total={4} current={3} /> : null}</View>
      <Text variant="display" style={styles.title}>
        {s.recovery.title}
      </Text>
      <Text variant="body" style={styles.body}>
        {s.recovery.body}
      </Text>
      <View style={styles.grid} accessible accessibilityLabel={`Recovery key: ${groups.join(', ').split('').join(' ')}`} testID="recovery-grid">
        {groups.map((g, i) => (
          <View key={i} style={styles.tile}>
            <Text variant="labelSmall">{i + 1}</Text>
            <Text variant="secretLarge" selectable={false}>
              {g}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="label" style={styles.caption}>
        {s.recovery.caption}
      </Text>
      <Banner text={s.recovery.warning} />
      <View style={styles.check}>
        <Checkbox checked={checked} onChange={setChecked} label={s.recovery.check} />
      </View>
    </Screen>
  );
}

export function RecoveryConfirmScreen({ navigation, route }: ScreenProps<'RecoveryConfirm'>) {
  const mode = route.params.mode;
  const groups = peekRecoveryKey();
  const [g2, setG2] = useState('');
  const [g5, setG5] = useState('');
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const showMessage = useToast(st => st.showMessage);
  if (!groups) {
    return null;
  }

  async function onConfirm() {
    if (!groups || busy) {
      return;
    }
    if (!groupMatches(groups[1]!, g2) || !groupMatches(groups[4]!, g5)) {
      setWrong(true);
      return;
    }
    setBusy(true);
    if (mode === 'settings') {
      clearRecoveryKey();
      showMessage('New recovery key saved');
      navigation.pop(2);
      return;
    }
    // Step 4 offers fingerprint when the phone has it, and always a PIN.
    const bio = await session.biometricStatus();
    if (bio === 'available') {
      navigation.replace('EnableFingerprint');
    } else {
      navigation.replace('SetPin', { mode: 'onboarding' });
    }
  }

  return (
    <Screen scroll footer={<Button testID="recovery-confirm" title={s.common.continue} disabled={g2.length < 4 || g5.length < 4} loading={busy} onPress={onConfirm} />}>
      <View style={styles.top}>{mode === 'onboarding' ? <ProgressSteps total={4} current={3} /> : null}</View>
      <Text variant="display" style={styles.title}>
        {s.recovery.confirmTitle}
      </Text>
      <Text variant="body" style={styles.body}>
        {s.recovery.confirmBody}
      </Text>
      <View style={styles.inputs}>
        <Input testID="group2" label={s.recovery.group(2)} mono value={g2} onChangeText={t => {
            setG2(t);
            setWrong(false);
          }} autoCapitalize="characters" maxLength={6} />
        <Input testID="group5" label={s.recovery.group(5)} mono value={g5} onChangeText={t => {
            setG5(t);
            setWrong(false);
          }} autoCapitalize="characters" maxLength={6} error={wrong ? s.recovery.confirmWrong : null} />
      </View>
      <Button variant="link" title={s.recovery.back} onPress={() => navigation.goBack()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 16, paddingBottom: 24 },
  title: { marginBottom: 10 },
  body: { marginBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', flexGrow: 1, backgroundColor: color.raised, borderRadius: radius.input, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  caption: { marginVertical: 18 },
  check: { marginTop: 18 },
  inputs: { gap: 16, marginBottom: 12 },
});
