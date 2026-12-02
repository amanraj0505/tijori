import React from 'react';
import { Pressable, StyleSheet, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { color, icon as iconTok, radius } from '../tokens';

interface Props {
  icon: LucideIcon;
  accessibilityLabel: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  ghost?: boolean;
  tint?: string;
  fill?: string;
  size?: number;
  style?: ViewStyle;
  selected?: boolean;
  testID?: string;
}

/** 44 × 44, radius 14. Ghost = no background/border, muted icon. */
export function IconButton({ icon: Icon, accessibilityLabel, onPress, onPressIn, onPressOut, ghost, tint, fill, size, style, selected, testID }: Props) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      hitSlop={4}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={({ pressed }) => [styles.base, !ghost && styles.solid, pressed && styles.pressed, style]}
    >
      <Icon size={size ?? iconTok.row} color={tint ?? (ghost ? color.muted : color.text)} fill={fill ?? 'none'} strokeWidth={iconTok.stroke} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: 44, height: 44, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  solid: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  pressed: { opacity: 0.7 },
});
