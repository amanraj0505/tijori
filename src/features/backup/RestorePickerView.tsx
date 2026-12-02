import React from 'react';
import { StyleSheet, View } from 'react-native';
import { FileText, Upload } from 'lucide-react-native';
import { s } from '@/app/strings';
import { Button, Card, Input, ListRow, Text } from '@/ui/components';
import { color } from '@/ui/tokens';
import type { useRestorePicker } from './useRestorePicker';

export function RestorePickerView({ r, onOpen }: { r: ReturnType<typeof useRestorePicker>; onOpen: () => void }) {
  return (
    <View style={styles.wrap}>
      {r.file ? (
        <>
          <Card>
            <ListRow icon={FileText} title={r.file.name} subtitle={`Made ${r.file.envelope.createdAt.slice(0, 10)} · Tijori ${r.file.envelope.app}`} onPress={r.pick} />
          </Card>
          <Text variant="body">{s.backup.restorePasswordBody}</Text>
          <Input testID="restore-password" label={s.backup.backupPassword} secret value={r.password} onChangeText={r.setPassword} onSubmitEditing={onOpen} autoFocus />
          {r.error ? (
            <Text variant="label" color={color.alert} accessibilityLiveRegion="polite">
              {r.error}
            </Text>
          ) : null}
          <Button testID="restore-open" title={s.backup.open} onPress={onOpen} loading={r.busy} disabled={!r.password} />
        </>
      ) : (
        <>
          <Button testID="restore-pick" icon={Upload} title={s.backup.pickFile} onPress={r.pick} />
          {r.error ? (
            <Text variant="label" color={color.alert}>
              {r.error}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 16 } });
