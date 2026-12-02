import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { IconButton, Screen, Text } from '@/ui/components';
import { GeneratorPanel } from './GeneratorPanel';

export function GeneratorScreen({ navigation }: ScreenProps<'Generator'>) {
  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon={ChevronLeft} accessibilityLabel={s.common.back} onPress={() => navigation.goBack()} />
      </View>
      <Text variant="title" style={styles.title}>
        {s.generator.title}
      </Text>
      <GeneratorPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({ header: { paddingVertical: 12 }, title: { marginBottom: 16 } });
