import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { color, font, radius } from '../tokens';
import { Text } from './Text';

interface Props<T extends string> {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}

export function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <View style={styles.box} accessibilityRole="tablist">
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.seg, on && styles.on]}
          >
            <Text style={{ fontFamily: on ? font.interSemi : font.interMedium, fontSize: 15, lineHeight: 20, color: on ? color.text : color.muted }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.input, padding: 4 },
  seg: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: color.line },
});
