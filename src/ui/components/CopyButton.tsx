import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Check, Copy } from 'lucide-react-native';
import { haptic } from '../haptics';
import { useToast } from '../toastStore';
import { color, icon, radius } from '../tokens';

export type CopyFn = () => Promise<{ label: string; seconds: number } | null>;

/** Shared confirm state so a row can tint itself while its button shows ✓. */
export function useCopyConfirm(copy: CopyFn) {
  const [confirmed, setConfirmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showCopy = useToast(s => s.showCopy);
  const showMessage = useToast(s => s.showMessage);
  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
  }, []);
  const trigger = useCallback(async () => {
    try {
      const r = await copy();
      if (!r) {
        return;
      }
      haptic.light();
      showCopy(r.label, r.seconds);
      setConfirmed(true);
      if (timer.current) {
        clearTimeout(timer.current);
      }
      timer.current = setTimeout(() => setConfirmed(false), 2000);
    } catch {
      showMessage("Couldn't copy. Try again.");
    }
  }, [copy, showCopy, showMessage]);
  return { confirmed, trigger };
}

interface Props {
  confirmed: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}

/** Idle: ghost Copy icon. Confirmed: brass bg + Check (150 ms morph), back to idle after 2 s. */
export function CopyButton({ confirmed, onPress, accessibilityLabel }: Props) {
  const v = useSharedValue(confirmed ? 1 : 0);
  useEffect(() => {
    v.value = withTiming(confirmed ? 1 : 0, { duration: 150 });
  }, [confirmed, v]);
  const bg = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: 0.85 + v.value * 0.15 }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={confirmed ? 'Copied' : undefined}
      hitSlop={4}
      onPress={onPress}
      style={styles.base}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.bg, bg]} />
      {confirmed ? (
        <Check size={icon.row} color={color.onBrass} strokeWidth={2.25} />
      ) : (
        <Copy size={icon.row} color={color.muted} strokeWidth={icon.stroke} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: 44, height: 44, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  bg: { backgroundColor: color.brass, borderRadius: radius.input },
});
