import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { color } from '../tokens';
import { Text } from './Text';

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} onPress={() => onChange(!checked)} style={styles.row}>
      <View style={[styles.box, checked && styles.on]}>{checked ? <Check size={16} color={color.onBrass} strokeWidth={2.5} /> : null}</View>
      <Text variant="body" color={color.text} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: color.muted, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: color.brass, borderColor: color.brass },
  label: { flex: 1 },
});
