import React from 'react';
import { StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { Button, Logo, Screen, Text, Wordmark } from '@/ui/components';

export function WelcomeScreen({ navigation }: ScreenProps<'Welcome'>) {
  return (
    <Screen
      footer={
        <View style={styles.buttons}>
          <Button testID="create-vault" title={s.welcome.create} onPress={() => navigation.navigate('CreatePassword')} />
          <Button variant="secondary" title={s.welcome.restore} onPress={() => navigation.navigate('RestoreStart')} />
        </View>
      }
    >
      <View style={styles.center}>
        <Logo size={64} />
        <Wordmark large />
        <Text variant="body" center style={styles.tagline}>
          {s.brandLine}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  tagline: { marginTop: 6, maxWidth: 280 },
  buttons: { gap: 12 },
});
