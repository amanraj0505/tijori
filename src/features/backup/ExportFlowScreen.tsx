import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { checkStrength } from '@/features/generator/strength';
import { scoreCaption } from '@/features/generator/generator';
import { exportBackup, exportCsv } from '@/services/backup';
import { verifyPassword } from '@/services/session';
import { Banner, Button, Checkbox, Input, Screen, StrengthBar, Text } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { color } from '@/ui/tokens';
import { BackHeader } from '../settings/Header';

export function ExportFlowScreen({ navigation, route }: ScreenProps<'ExportFlow'>) {
  const csv = !!route.params?.csv;
  const [master, setMaster] = useState('');
  const [different, setDifferent] = useState(false);
  const [other, setOther] = useState('');
  const [otherConfirm, setOtherConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [ack, setAck] = useState(false);
  const strength = useMemo(() => checkStrength(other), [other]);

  const ready = csv ? ack && master.length > 0 : different ? strength.score >= 3 && other === otherConfirm && master.length > 0 : master.length > 0;

  async function run() {
    if (!ready || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (csv) {
        setDone(await exportCsv(master));
      } else {
        // With a different password, the master password is still checked first.
        if (different) {
          if (!(await verifyPassword(master))) {
            throw Object.assign(new Error('auth'), { code: 'AUTH_FAILED' });
          }
        }
        const r = await exportBackup(different ? other : master, { isMasterPassword: !different });
        setDone(r.itemCount);
      }
      haptic.light();
      setMaster('');
      setOther('');
      setOtherConfirm('');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'CANCELLED') {
        haptic.error();
        setError(code === 'AUTH_FAILED' ? s.lock.wrong : code === 'LOCKED_OUT' ? s.lock.tooMany(0) : "The backup couldn't be written or verified. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) {
    return (
      <Screen footer={<Button title={s.common.done} onPress={() => navigation.goBack()} />}>
        <View style={styles.done}>
          <ShieldCheck size={56} color={color.brass} strokeWidth={1.5} />
          <Text variant="title" center testID="backup-verified">
            {csv ? `Exported ${done} items` : s.backup.verified(done)}
          </Text>
          {csv ? <Banner text="This file is not encrypted. Import it, then delete it." /> : null}
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll footer={<Button testID="export-run" title={s.backup.saveFile} onPress={run} loading={busy} disabled={!ready} variant={csv ? 'danger' : 'primary'} />}>
      <BackHeader title={csv ? s.backup.csv : s.backup.exportTitle} />
      <View style={styles.form}>
        {csv ? (
          <>
            <Banner text={s.backup.csvBody + ' Anyone with the file can read every password in it.'} />
            <Checkbox checked={ack} onChange={setAck} label="I understand this file is not protected" />
          </>
        ) : (
          <Text variant="body">{s.backup.exportBody}</Text>
        )}
        <Input testID="export-master" label={s.create.password} secret value={master} onChangeText={setMaster} error={error} />
        {!csv ? <Checkbox checked={different} onChange={setDifferent} label={s.backup.differentPassword} /> : null}
        {!csv && different ? (
          <>
            <Input label={s.backup.backupPassword} secret value={other} onChangeText={setOther} />
            <StrengthBar score={other ? strength.score : 0} caption={other ? scoreCaption(strength.score) : undefined} />
            <Input label={s.backup.confirmBackupPassword} secret value={otherConfirm} onChangeText={setOtherConfirm} error={otherConfirm && otherConfirm !== other ? s.create.mismatch : null} />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16, marginTop: 8 },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
});
