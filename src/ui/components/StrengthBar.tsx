import React from 'react';
import { StyleSheet, View } from 'react-native';
import { color } from '../tokens';
import { Text } from './Text';

/** 4 segments, 5 px tall, gap 6; filled segments brass. score: 0–4. */
export function StrengthBar({ score, caption }: { score: number; caption?: string }) {
  return (
    <View accessible accessibilityLabel={caption ? `Strength: ${caption}` : `Strength ${score} of 4`}>
      <View style={styles.row}>
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={[styles.seg, { backgroundColor: i < score ? color.brass : color.line }]} />
        ))}
      </View>
      {caption ? (
        <Text variant="label" style={styles.caption}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

export function ProgressSteps({ total, current }: { total: number; current: number }) {
  return (
    <View accessible accessibilityLabel={`Step ${current} of ${total}`}>
      <View style={styles.row}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.step, { backgroundColor: i < current ? color.brass : color.line }]} />
        ))}
      </View>
      <Text variant="label" style={styles.caption}>
        {current} of {total}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  seg: { flex: 1, height: 5, borderRadius: 3 },
  step: { flex: 1, height: 4, borderRadius: 2 },
  caption: { marginTop: 8 },
});
