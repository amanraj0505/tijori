import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { IconButton, Screen, Text } from '@/ui/components';
import { PasswordUnlockForm } from './PasswordUnlockForm';

export function PasswordUnlockScreen({ navigation, route }: ScreenProps<'PasswordUnlock'>) {
  const mode = route.params?.mode ?? 'password';
  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon={ChevronLeft} accessibilityLabel={s.common.back} onPress={() => navigation.goBack()} />
      </View>
      <Text variant="title" style={styles.title}>
        {mode === 'password' ? s.lock.passwordTitle : s.lock.recoveryTitle}
      </Text>
      <PasswordUnlockForm key={mode} mode={mode} onSwitchMode={() => navigation.setParams({ mode: mode === 'password' ? 'recovery' : 'password' })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingVertical: 12 },
  title: { marginBottom: 20 },
});
