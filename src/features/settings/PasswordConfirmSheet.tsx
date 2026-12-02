import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import * as session from '@/services/session';
import { BottomSheet, Button, Input, Text } from '@/ui/components';
import { haptic } from '@/ui/haptics';

/** Re-asks for the master password (throttled like unlock). */
export function PasswordConfirmSheet({
  visible,
  title = s.settings.confirmWithPassword,
  body,
  onClose,
  onConfirmed,
  confirmLabel = s.common.continue,
}: {
  visible: boolean;
  title?: string;
  body?: string;
  onClose: () => void;
  onConfirmed: (password: string) => void | Promise<void>;
  confirmLabel?: string;
}) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) {
      setPw('');
      setError(null);
      setBusy(false);
    }
  }, [visible]);

  async function submit() {
    if (!pw || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (await session.verifyPassword(pw)) {
        const p = pw;
        setPw('');
        await onConfirmed(p);
      } else {
        haptic.error();
        const wait = Math.ceil(session.lockoutRemainingMs() / 1000);
        setError(wait > 0 ? s.lock.tooMany(wait) : s.lock.wrong);
      }
    } catch (e) {
      const wait = Math.ceil(session.lockoutRemainingMs() / 1000);
      setError((e as { code?: string }).code === 'LOCKED_OUT' ? s.lock.tooMany(wait) : s.lock.wrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={title}>
      <View style={styles.wrap}>
        <Text variant="heading">{title}</Text>
        {body ? <Text variant="body">{body}</Text> : null}
        <Input testID="confirm-master" label={s.create.password} secret value={pw} onChangeText={setPw} onSubmitEditing={submit} autoFocus error={error} />
        <Button title={confirmLabel} onPress={submit} loading={busy} disabled={!pw} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 14 } });
