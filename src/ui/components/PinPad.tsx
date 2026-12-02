import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Delete } from 'lucide-react-native';
import { color, font } from '../tokens';
import { Text } from './Text';

interface Props {
  length: number;
  filled: number;
  onDigit: (d: string) => void;
  onBackspace: () => void;
  error?: boolean;
  disabled?: boolean;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];

/**
 * In-app PIN pad: no system keyboard, so no IME learning, clipboard or suggestions ever see
 * the PIN. Dots show progress; digits are never shown.
 */
export function PinPad({ length, filled, onDigit, onBackspace, error, disabled }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.dots} accessible accessibilityLabel={`${filled} of ${length} digits entered`}>
        {Array.from({ length }, (_, i) => (
          <View
            key={i}
            style={[styles.dot, i < filled ? styles.dotOn : null, error ? { borderColor: color.alert, backgroundColor: i < filled ? color.alert : 'transparent' } : null]}
          />
        ))}
      </View>
      <View style={styles.grid}>
        {KEYS.map((k, i) =>
          k === '' ? (
            <View key={i} style={styles.key} />
          ) : (
            <Pressable
              key={i}
              testID={k === '⌫' ? 'pin-backspace' : `pin-${k}`}
              accessibilityRole="button"
              accessibilityLabel={k === '⌫' ? 'Delete' : k}
              disabled={disabled}
              onPress={() => (k === '⌫' ? onBackspace() : onDigit(k))}
              style={({ pressed }) => [styles.key, k !== '⌫' && styles.keyFill, pressed && { backgroundColor: color.line }, disabled && { opacity: 0.4 }]}
            >
              {k === '⌫' ? <Delete size={26} color={color.text} strokeWidth={1.75} /> : <Text style={styles.digit}>{k}</Text>}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 28 },
  dots: { flexDirection: 'row', gap: 16 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: color.muted },
  dotOn: { backgroundColor: color.brass, borderColor: color.brass },
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 288, justifyContent: 'space-between', rowGap: 14 },
  key: { width: 84, height: 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  keyFill: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  digit: { fontFamily: font.manropeBold, fontSize: 28, lineHeight: 34, color: color.text },
});
