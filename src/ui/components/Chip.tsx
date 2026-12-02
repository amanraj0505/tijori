import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { color, font, radius } from '../tokens';
import { Text } from './Text';

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[styles.base, active ? styles.active : styles.idle]}
    >
      <Text style={{ fontFamily: active ? font.interSemi : font.interMedium, fontSize: 14, lineHeight: 18, color: active ? color.onBrass : color.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 36, paddingHorizontal: 16, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: color.brass },
  idle: { borderWidth: 1, borderColor: color.line },
});
