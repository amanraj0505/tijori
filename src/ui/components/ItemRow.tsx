import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ItemSummary } from '@/core/model';
import { color, font } from '../tokens';
import { CopyButton, useCopyConfirm, type CopyFn } from './CopyButton';
import { ItemIconTile } from './ItemIconTile';
import { Text } from './Text';

interface Props {
  item: ItemSummary;
  onPress: () => void;
  /** Press and hold: item actions (edit, favorite, move to trash). */
  onLongPress?: () => void;
  onCopyPrimary: CopyFn;
  primaryLabel: string;
}

const MORE = { name: 'more', label: 'More actions' } as const;

/** Masked values ("•••• 1234", "ABCDE••••F") use the secret font; plain text doesn't. */
const hasMask = (s: string | null) => !!s && s.includes('•');

export function ItemRow({ item, onPress, onLongPress, onCopyPrimary, primaryLabel }: Props) {
  const { confirmed, trigger } = useCopyConfirm(onCopyPrimary);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${item.subtitle ? ', ' + item.subtitle.replace(/•+/g, 'ending') : ''}`}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityActions={onLongPress ? [MORE] : undefined}
      onAccessibilityAction={e => e.nativeEvent.actionName === MORE.name && onLongPress?.()}
      style={({ pressed }) => [styles.row, confirmed && styles.confirmed, pressed && styles.pressed]}
    >
      <ItemIconTile type={item.type} />
      <View style={styles.texts}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {item.title}
        </Text>
        {item.subtitle ? (
          <Text
            variant="label"
            numberOfLines={1}
            style={hasMask(item.subtitle) ? { fontFamily: font.mono, fontSize: 13 } : null}
          >
            {item.subtitle}
          </Text>
        ) : null}
      </View>
      <CopyButton confirmed={confirmed} onPress={trigger} accessibilityLabel={`Copy ${primaryLabel.toLowerCase()} for ${item.title}`} />
    </Pressable>
  );
}

export function FavoriteCard({ item, onPress, onLongPress }: { item: ItemSummary; onPress: () => void; onLongPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, favorite`}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityActions={onLongPress ? [MORE] : undefined}
      onAccessibilityAction={e => e.nativeEvent.actionName === MORE.name && onLongPress?.()}
      style={({ pressed }) => [styles.fav, pressed && styles.pressed]}>
      <ItemIconTile type={item.type} size="favorite" />
      <Text style={styles.favTitle} numberOfLines={1}>
        {item.title}
      </Text>
      {item.subtitle ? (
        <Text variant="labelSmall" numberOfLines={1} style={hasMask(item.subtitle) ? { fontFamily: font.mono } : null}>
          {item.subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 2, minHeight: 64, borderBottomWidth: 1, borderBottomColor: color.divider },
  confirmed: { backgroundColor: color.brassTint },
  pressed: { opacity: 0.75 },
  texts: { flex: 1, gap: 2 },
  fav: { flex: 1, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: 18, padding: 14, gap: 10, minWidth: 0 },
  favTitle: { fontFamily: font.interSemi, fontSize: 15, lineHeight: 20, color: color.text },
});
