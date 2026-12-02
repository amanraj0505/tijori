import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useVaultList } from '@/app/stores';
import type { BackupPayload } from '@/core/formats/tijoriBackup';
import { restorePayload } from '@/services/backup';
import { Button, Screen, Text } from '@/ui/components';
import { useToast } from '@/ui/toastStore';
import { BackHeader } from '../settings/Header';
import { PasswordConfirmSheet } from '../settings/PasswordConfirmSheet';
import { RestorePickerView } from './RestorePickerView';
import { useRestorePicker } from './useRestorePicker';

/** Restore into the existing vault: Merge, or Replace (confirmed with the master password). */
export function RestoreFlowScreen({ navigation }: ScreenProps<'RestoreFlow'>) {
  const r = useRestorePicker();
  const [payload, setPayload] = useState<BackupPayload | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const refresh = useVaultList(st => st.refresh);
  const showMessage = useToast(st => st.showMessage);

  async function apply(mode: 'merge' | 'replace') {
    if (!payload) {
      return;
    }
    setBusy(true);
    try {
      const res = await restorePayload(payload, mode);
      setPayload(null);
      await refresh();
      showMessage(s.backup.restored(res.added) + (res.skipped ? ` · ${res.skipped} already here` : ''));
      navigation.popToTop();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll>
      <BackHeader title={s.backup.restoreTitle} />
      {payload ? (
        <View style={styles.choices}>
          <Text variant="heading" testID="restore-found">
            {s.backup.found(payload.itemCount)}
          </Text>
          <Text variant="body">{s.backup.mergeBody}</Text>
          <Button testID="restore-merge" title={s.backup.merge} onPress={() => apply('merge')} loading={busy} />
          <Text variant="body">{s.backup.replaceBody}</Text>
          <Button variant="danger" title={s.backup.replace} onPress={() => setConfirmReplace(true)} disabled={busy} />
        </View>
      ) : (
        <RestorePickerView
          r={r}
          onOpen={async () => {
            const p = await r.open();
            if (p) {
              setPayload(p);
            }
          }}
        />
      )}
      <PasswordConfirmSheet
        visible={confirmReplace}
        title={s.backup.replace}
        body={s.backup.replaceBody}
        confirmLabel={s.backup.replace}
        onClose={() => setConfirmReplace(false)}
        onConfirmed={async () => {
          setConfirmReplace(false);
          await apply('replace');
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ choices: { gap: 14, marginTop: 8 } });
