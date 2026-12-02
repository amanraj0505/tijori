import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Info, Palette, ShieldCheck, Trash2, Upload, Wand2, WifiOff } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import * as vault from '@/services/vault';
import { Card, Divider, ListRow, Screen } from '@/ui/components';
import { BackHeader, Section } from './Header';

export function SettingsScreen({ navigation }: ScreenProps<'Settings'>) {
  const [trashCount, setTrashCount] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      vault.countTrash().then(setTrashCount, () => setTrashCount(null));
    }, []),
  );
  return (
    <Screen scroll>
      <BackHeader title={s.settings.title} />
      <Section title={s.settings.security} />
      <Card>
        <ListRow testID="security-settings" icon={ShieldCheck} title={s.settings.security} subtitle="Auto-lock, clipboard, fingerprint, master password" onPress={() => navigation.navigate('SecuritySettings')} />
        <Divider />
        <ListRow icon={Wand2} title={s.settings.generator} onPress={() => navigation.navigate('Generator')} />
      </Card>
      <Section title={s.settings.backup} />
      <Card>
        <ListRow testID="open-backup" icon={Upload} title={s.settings.backup} subtitle="Encrypted backup, restore, Google Keep import" onPress={() => navigation.navigate('Backup')} />
        <Divider />
        <ListRow
          testID="open-trash"
          icon={Trash2}
          title={s.trash.title}
          subtitle={trashCount === null ? undefined : s.trash.settingsBody(trashCount)}
          onPress={() => navigation.navigate('Trash')}
        />
      </Card>
      <Section title={s.settings.appearance} />
      <Card>
        <ListRow icon={Palette} title={s.settings.appearance} subtitle={s.settings.appearanceBody} chevron={false} />
      </Card>
      <Section title={s.settings.about} />
      <Card>
        <ListRow icon={Info} title={s.settings.about} onPress={() => navigation.navigate('About')} />
        <Divider />
        <ListRow icon={WifiOff} title="No internet permission" subtitle="Nothing leaves this phone" chevron={false} />
      </Card>
    </Screen>
  );
}
