import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '../toastStore';
import { color, font } from '../tokens';
import { Text } from './Text';

const R = 9;
const C = 2 * Math.PI * R;

/** Global toast. Countdown ring empties over the clipboard timeout. */
export function CopyToast() {
  const { label, message, action, seconds, startedAt, key, hide } = useToast();
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(Date.now());
  const visible = label !== null || message !== null;

  useEffect(() => {
    if (!visible) {
      return;
    }
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [visible, key]);

  const elapsed = (now - startedAt) / 1000;
  const left = Math.max(0, Math.ceil(seconds - elapsed));
  useEffect(() => {
    if (visible && elapsed >= seconds) {
      hide();
    }
  }, [visible, elapsed, seconds, hide]);

  if (!visible) {
    return null;
  }
  const frac = Math.max(0, 1 - elapsed / Math.max(seconds, 0.001));
  return (
    <View pointerEvents={action ? 'box-none' : 'none'} style={[styles.wrap, { bottom: insets.bottom + 36 }]}>
      <Animated.View key={key} entering={FadeInDown.duration(180)} exiting={FadeOut.duration(150)} style={styles.pill} accessibilityLiveRegion="polite" accessibilityRole="text">
        {label !== null ? (
          <>
            <Svg width={24} height={24} viewBox="0 0 24 24">
              <Circle cx={12} cy={12} r={R} stroke={color.toastTrack} strokeWidth={3} fill="none" />
              <Circle
                cx={12}
                cy={12}
                r={R}
                stroke={color.toastText}
                strokeWidth={3}
                fill="none"
                strokeDasharray={`${C} ${C}`}
                strokeDashoffset={C * (1 - frac)}
                strokeLinecap="round"
                transform="rotate(-90 12 12)"
              />
            </Svg>
            <Text style={styles.text}>
              {label} copied · clears in {left}s
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.text}>{message}</Text>
            {action ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={action.label}
                hitSlop={12}
                onPress={() => {
                  hide();
                  action.run();
                }}
                style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.actionText}>{action.label}</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  pill: {
    backgroundColor: color.toastBg,
    borderRadius: 999,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: '100%',
  },
  text: { fontFamily: font.interSemi, fontSize: 14, lineHeight: 19, color: color.toastText, flexShrink: 1 },
  action: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 },
  actionText: { fontFamily: font.interSemi, fontSize: 14, lineHeight: 19, color: color.toastText, textDecorationLine: 'underline' },
});
