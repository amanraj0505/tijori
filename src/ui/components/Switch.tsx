import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, useReducedMotion } from 'react-native-reanimated';
import { color } from '../tokens';

interface Props {
  value: boolean;
  onValueChange: (v: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
}

/** 48 × 28 track, 22 px knob. On: brass track, ink knob, right. */
export function Switch({ value, onValueChange, accessibilityLabel, disabled }: Props) {
  const reduce = useReducedMotion();
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    x.value = reduce ? (value ? 1 : 0) : withTiming(value ? 1 : 0, { duration: 160 });
  }, [value, reduce, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: 3 + x.value * 20 }] }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      hitSlop={8}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={[styles.track, { backgroundColor: value ? color.brass : color.line, opacity: disabled ? 0.4 : 1 }]}
    >
      <Animated.View style={[styles.knob, { backgroundColor: value ? color.ink : color.muted }, knob]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 48, height: 28, borderRadius: 14, justifyContent: 'center' },
  knob: { width: 22, height: 22, borderRadius: 11 },
});
