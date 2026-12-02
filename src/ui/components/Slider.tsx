import React, { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { color } from '../tokens';

interface Props {
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
  accessibilityLabel: string;
}

/** Minimal slider on the responder system (no extra native dependency). Adjustable for TalkBack. */
export function Slider({ min, max, value, onChange, accessibilityLabel }: Props) {
  const [w, setW] = useState(0);
  const last = useRef(value);
  const frac = (value - min) / (max - min);

  function update(e: GestureResponderEvent) {
    if (!w) {
      return;
    }
    const x = Math.max(0, Math.min(w, e.nativeEvent.locationX));
    const v = Math.round(min + (x / w) * (max - min));
    if (v !== last.current) {
      last.current = v;
      onChange(v);
    }
  }

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => onChange(Math.max(min, Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
      style={styles.hit}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={update}
      onResponderMove={update}
    >
      <View pointerEvents="none" style={styles.track}>
        <View style={[styles.fill, { width: `${frac * 100}%` }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: Math.max(0, frac * w - 12) }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: color.line, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: color.brass },
  thumb: { position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: color.text, top: 10 },
});
