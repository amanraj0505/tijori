import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Plus } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '../tokens';

export function Fab({ onPress, accessibilityLabel = 'Add item' }: { onPress: () => void; accessibilityLabel?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      testID="fab"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.fab, { bottom: 28 + insets.bottom }, pressed && { opacity: 0.85 }]}
    >
      <Plus size={26} color={color.onBrass} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: color.brass,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 10px 30px rgba(0,0,0,0.45)',
  },
});
