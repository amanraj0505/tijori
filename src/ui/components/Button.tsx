import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { color, font, icon as iconTok, radius } from '../tokens';
import { Text } from './Text';

interface Props {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  icon?: LucideIcon;
  disabled?: boolean;
  loading?: boolean;
  subtitle?: string;
  style?: ViewStyle;
  accessibilityLabel?: string;
  testID?: string;
}

export function Button({ title, onPress, variant = 'primary', icon: Icon, disabled, loading, subtitle, style, accessibilityLabel, testID }: Props) {
  const v = variants[variant];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [styles.base, v.box, off && styles.disabled, pressed && !off && styles.pressed, style]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon size={iconTok.button} color={v.fg} strokeWidth={iconTok.stroke} /> : null}
          <View style={styles.texts}>
            <Text style={[v.text, { color: v.fg }]} numberOfLines={2} center>
              {title}
            </Text>
            {subtitle ? (
              <Text variant="labelSmall" color={variant === 'danger' ? color.alert : color.muted} center>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      )}
    </Pressable>
  );
}

const variants = {
  primary: { box: { backgroundColor: color.brass }, fg: color.onBrass, text: { fontFamily: font.manropeBold, fontSize: 17, lineHeight: 22 } },
  secondary: { box: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line }, fg: color.text, text: { fontFamily: font.interSemi, fontSize: 16, lineHeight: 22 } },
  danger: { box: { backgroundColor: color.alertSoft, borderWidth: 1, borderColor: color.alertBorder }, fg: color.alert, text: { fontFamily: font.interSemi, fontSize: 16, lineHeight: 22 } },
  link: { box: { backgroundColor: 'transparent', minHeight: 44 }, fg: color.muted, text: { fontFamily: font.interSemi, fontSize: 15, lineHeight: 20 } },
} as const;

const styles = StyleSheet.create({
  base: { minHeight: 56, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  texts: { alignItems: 'center', flexShrink: 1 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.85 },
});
