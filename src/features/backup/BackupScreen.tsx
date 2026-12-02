import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Download, FileText, ShieldCheck, TriangleAlert, Upload, WifiOff } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useSession } from '@/app/stores';
import { CSV_ENABLED } from '@/core/formats/csv';
import * as session from '@/services/session';
import { Button, Card, Divider, ListRow, Screen, Switch, Text } from '@/ui/components';
import { relativeTime } from '@/ui/format';
import { color, tintBg } from '@/ui/tokens';
import { BackHeader } from '../settings/Header';

export function BackupScreen({ navigation }: ScreenProps<'Backup'>) {
  const { lastBackupAt, lastBackupItemCount, prefs } = useSession();
  const has = lastBackupAt !== null;
  return (
    <Screen scroll>
      <BackHeader title={s.backup.title} />
      <Card style={[styles.status, has ? null : { borderColor: color.alertBorder, backgroundColor: color.alertSoft }]}>
        <View style={[styles.statusTile, { backgroundColor: tintBg(has ? color.brass : color.alert) }]}>
          {has ? <ShieldCheck size={24} color={color.brass} strokeWidth={1.75} /> : <TriangleAlert size={24} color={color.alert} strokeWidth={1.75} />}
        </View>
        <View style={styles.statusText}>
          <Text variant="bodyStrong" color={has ? undefined : color.alert}>
            {has ? s.backup.lastVerified : s.backup.none}
          </Text>
          <Text variant="label">{has ? s.backup.lastLine(relativeTime(lastBackupAt!, session.now()), lastBackupItemCount ?? 0) : s.backup.noneBody}</Text>
        </View>
      </Card>
      <Button testID="export-backup" title={s.backup.export} icon={Download} onPress={() => navigation.navigate('ExportFlow')} style={styles.export} />
      <Text variant="label" center style={styles.caption}>
        {s.backup.exportCaption}
      </Text>
      <Card>
        <ListRow testID="restore-backup" icon={Upload} title={s.backup.restore} onPress={() => navigation.navigate('RestoreFlow')} />
        <Divider />
        <ListRow testID="keep-import" icon={FileText} title={s.backup.keep} onPress={() => navigation.navigate('KeepImportWizard')} />
        <Divider />
        <ListRow
          title={s.backup.reminder}
          subtitle={s.backup.reminderBody}
          chevron={false}
          trailing={
            <Switch
              value={prefs?.backupReminderDays != null}
              onValueChange={v => session.updatePrefs({ backupReminderDays: v ? 30 : null })}
              accessibilityLabel={s.backup.reminder}
            />
          }
        />
      </Card>
      {CSV_ENABLED ? (
        <Button variant="danger" title={s.backup.csv} subtitle={s.backup.csvBody} onPress={() => navigation.navigate('ExportFlow', { csv: true })} style={styles.csv} />
      ) : null}
      <View style={styles.footer}>
        <WifiOff size={16} color={color.muted} strokeWidth={1.75} />
        <Text variant="label">{s.backup.offline}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', gap: 14, padding: 16, alignItems: 'center', marginTop: 8 },
  statusTile: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  statusText: { flex: 1, gap: 2 },
  export: { marginTop: 20 },
  caption: { marginTop: 10, marginBottom: 20 },
  csv: { marginTop: 20 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 28 },
});
