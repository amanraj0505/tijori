import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { color, icon as iconTok } from '../tokens';
import { Text } from './Text';

interface Props {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  onPress?: () => void;
  trailing?: React.ReactNode;
  chevron?: boolean;
  danger?: boolean;
  testID?: string;
}

/** Settings-style row inside a Card. */
export function ListRow({ title, subtitle, icon: Icon, onPress, trailing, chevron = !!onPress, danger, testID }: Props) {
  return (
    <Pressable testID={testID} accessibilityRole={onPress ? 'button' : undefined} onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.raised }]}>
      {Icon ? <Icon size={iconTok.row} color={danger ? color.alert : color.muted} strokeWidth={iconTok.stroke} /> : null}
      <View style={styles.texts}>
        <Text variant="bodyStrong" color={danger ? color.alert : undefined}>
          {title}
        </Text>
        {subtitle ? <Text variant="label">{subtitle}</Text> : null}
      </View>
      {trailing}
      {chevron ? <ChevronRight size={iconTok.row} color={color.muted} strokeWidth={iconTok.stroke} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, minHeight: 60 },
  texts: { flex: 1, gap: 2 },
});
