import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import * as session from '@/services/session';
import { Button, Input, Text } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { afterUnlock } from './unlock';

/** Master password or recovery key entry with the brute-force throttle countdown. */
export function PasswordUnlockForm({ mode, onSwitchMode }: { mode: 'password' | 'recovery'; onSwitchMode?: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(Math.ceil(session.lockoutRemainingMs() / 1000));

  useEffect(() => {
    if (wait <= 0) {
      return;
    }
    const t = setInterval(() => {
      const left = Math.ceil(session.lockoutRemainingMs() / 1000);
      setWait(left);
      if (left <= 0) {
        setError(null);
      }
    }, 250);
    return () => clearInterval(t);
  }, [wait]);

  async function submit() {
    if (!value || busy || wait > 0) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === 'password') {
        await session.unlockWithPassword(value);
      } else {
        await session.unlockWithRecovery(value);
      }
      setValue('');
      await afterUnlock();
    } catch (e) {
      const code = (e as { code?: string }).code;
      haptic.error();
      const left = Math.ceil(session.lockoutRemainingMs() / 1000);
      setWait(left);
      if (code === 'LOCKED_OUT' || left > 0) {
        setError(s.lock.tooMany(left));
      } else if (code === 'INVALID_RECOVERY_KEY') {
        setError(s.lock.recoveryInvalid);
      } else if (code === 'AUTH_FAILED') {
        setError(s.lock.wrong);
      } else {
        setError("Couldn't open the vault. Try again.");
      }
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Input
        testID={mode === 'password' ? 'unlock-password' : 'unlock-recovery'}
        label={mode === 'password' ? s.create.password : s.lock.recoveryTitle}
        secret={mode === 'password'}
        mono={mode === 'recovery'}
        autoCapitalize={mode === 'recovery' ? 'characters' : 'none'}
        value={value}
        onChangeText={t => {
          setValue(t);
          if (wait <= 0) {
            setError(null);
          }
        }}
        onSubmitEditing={submit}
        autoFocus
        error={error ? (wait > 0 ? s.lock.tooMany(wait) : error) : null}
      />
      {mode === 'recovery' ? <Text variant="label">{s.lock.recoveryBody}</Text> : null}
      <Button testID="unlock-submit" title={s.lock.unlock} onPress={submit} loading={busy} disabled={!value || wait > 0} />
      {onSwitchMode ? (
        <Button variant="link" title={mode === 'password' ? s.lock.useRecovery : s.lock.usePassword} onPress={onSwitchMode} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 14 } });
