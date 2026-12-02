import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { checkStrength } from '@/features/generator/strength';
import { scoreCaption } from '@/features/generator/generator';
import * as session from '@/services/session';
import { Banner, Button, Input, Screen, StrengthBar } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { useToast } from '@/ui/toastStore';
import { BackHeader } from './Header';

/** Re-wraps the vault key only; items are not re-encrypted. */
export function ChangePasswordScreen({ navigation, route }: ScreenProps<'ChangePassword'>) {
  const forced = !!route.params?.forced;
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = useMemo(() => checkStrength(pw), [pw]);
  const showMessage = useToast(st => st.showMessage);
  const ok = strength.score >= 3 && pw === confirm && (forced || current.length > 0);

  async function save() {
    if (!ok || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!forced && !(await session.verifyPassword(current))) {
        haptic.error();
        setError(s.lock.wrong);
        setBusy(false);
        return;
      }
      await session.changePassword(pw);
      haptic.light();
      showMessage(s.settings.passwordChanged);
      if (!forced) {
        navigation.goBack();
      }
    } catch {
      setError("Couldn't change the password. Try again.");
      setBusy(false);
    }
  }

  return (
    <Screen scroll footer={<Button testID="save-password" title={s.edit.save} disabled={!ok} loading={busy} onPress={save} />}>
      <BackHeader title={s.settings.changePassword} hideBack={forced} />
      <View style={styles.form}>
        {forced ? <Banner tone="brass" text={s.settings.mustChange} /> : null}
        {!forced ? <Input label="Current master password" secret value={current} onChangeText={setCurrent} error={error} /> : null}
        <Input testID="new-password" label={s.settings.newPassword} secret value={pw} onChangeText={setPw} />
        <StrengthBar score={pw ? strength.score : 0} caption={pw ? (strength.score < 3 ? strength.warning || s.create.weak : scoreCaption(strength.score)) : undefined} />
        <Input testID="new-password-confirm" label={s.create.confirm} secret value={confirm} onChangeText={setConfirm} error={confirm && confirm !== pw && confirm.length >= pw.length ? s.create.mismatch : forced ? error : null} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: 16, marginTop: 12 } });
