import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { s } from '@/app/strings';
import type { ItemType } from '@/core/model';
import { BottomSheet, ItemIconTile, Text } from '@/ui/components';
import { color, font } from '@/ui/tokens';
import { TEMPLATES, TYPE_ORDER } from './templates';

export function TypePickerSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (t: ItemType) => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={s.picker.title}>
      <Text variant="heading">{s.picker.title}</Text>
      <Text variant="label" style={styles.sub}>
        {s.picker.subtitle}
      </Text>
      <View style={styles.grid}>
        {TYPE_ORDER.map(t => (
          <Pressable
            key={t}
            testID={`type-${t}`}
            accessibilityRole="button"
            accessibilityLabel={`${TEMPLATES[t].label}. ${TEMPLATES[t].hint}`}
            onPress={() => onPick(t)}
            style={({ pressed }) => [styles.tile, t === 'custom' && styles.dashed, pressed && { backgroundColor: color.line }]}
          >
            <ItemIconTile type={t} />
            <Text style={styles.name} numberOfLines={1}>
              {TEMPLATES[t].label}
            </Text>
            <Text variant="labelSmall" numberOfLines={1}>
              {TEMPLATES[t].hint}
            </Text>
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: 4, marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', flexGrow: 1, backgroundColor: color.raised, borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: 'transparent' },
  dashed: { borderStyle: 'dashed', borderColor: color.line, backgroundColor: 'transparent' },
  name: { fontFamily: font.interSemi, fontSize: 15, lineHeight: 20, color: color.text },
});
