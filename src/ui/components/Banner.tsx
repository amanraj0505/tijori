import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { TriangleAlert, X } from 'lucide-react-native';
import { color, icon, radius } from '../tokens';
import { Text } from './Text';

interface Props {
  text: string;
  onDismiss?: () => void;
  tone?: 'alert' | 'brass';
  action?: React.ReactNode;
}

export function Banner({ text, onDismiss, tone = 'alert', action }: Props) {
  const fg = tone === 'alert' ? color.alert : color.brass;
  return (
    <View style={[styles.box, { backgroundColor: tone === 'alert' ? color.alertSoft : color.brassSoft }]} accessibilityRole="alert">
      <TriangleAlert size={20} color={fg} strokeWidth={icon.stroke} />
      <View style={styles.body}>
        <Text style={styles.text} color={color.text}>
          {text}
        </Text>
        {action}
      </View>
      {onDismiss ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={12} onPress={onDismiss}>
          <X size={18} color={color.muted} strokeWidth={icon.stroke} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.button, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  body: { flex: 1, gap: 10 },
  text: { fontSize: 14, lineHeight: 20 },
});
