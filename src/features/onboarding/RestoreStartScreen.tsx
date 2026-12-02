import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { holdRestore } from '@/services/transient';
import { IconButton, Screen, Text } from '@/ui/components';
import { useToast } from '@/ui/toastStore';
import { RestorePickerView } from '../backup/RestorePickerView';
import { useRestorePicker } from '../backup/useRestorePicker';

/** Welcome → Restore: open the backup first, then create this phone's master password. */
export function RestoreStartScreen({ navigation }: ScreenProps<'RestoreStart'>) {
  const r = useRestorePicker();
  const showMessage = useToast(st => st.showMessage);
  async function onOpen() {
    const payload = await r.open();
    if (payload) {
      holdRestore(payload);
      showMessage(s.backup.found(payload.itemCount));
      navigation.replace('CreatePassword', { restore: true });
    }
  }
  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon={ChevronLeft} accessibilityLabel={s.common.back} onPress={() => navigation.goBack()} />
      </View>
      <Text variant="display" style={styles.title}>
        {s.backup.restoreTitle}
      </Text>
      <RestorePickerView r={r} onOpen={onOpen} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingVertical: 12 },
  title: { marginBottom: 20 },
});
