import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Pencil, Star, Trash2 } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ItemSummary } from '@/core/model';
import { BottomSheet, Card, Divider, ItemIconTile, ListRow, Text } from '@/ui/components';

interface Props {
  item: ItemSummary | null;
  onClose: () => void;
  onEdit: (item: ItemSummary) => void;
  onToggleFavorite: (item: ItemSummary) => void;
  onTrash: (item: ItemSummary) => void;
}

/** Press-and-hold menu for a list row: edit, favorite, move to trash (undo from the toast). */
export function ItemActionsSheet({ item, onClose, onEdit, onToggleFavorite, onTrash }: Props) {
  return (
    <BottomSheet visible={item !== null} onClose={onClose} accessibilityLabel={item?.title}>
      {item ? (
        <>
          <View style={styles.head}>
            <ItemIconTile type={item.type} />
            <Text variant="heading" numberOfLines={1} style={styles.title}>
              {item.title}
            </Text>
          </View>
          <Card>
            <ListRow testID="action-edit" icon={Pencil} title={s.home.edit} chevron={false} onPress={() => onEdit(item)} />
            <Divider />
            <ListRow
              icon={Star}
              title={item.favorite ? s.detail.unfavorite : s.detail.favorite}
              chevron={false}
              onPress={() => onToggleFavorite(item)}
            />
            <Divider />
            <ListRow testID="action-trash" icon={Trash2} title={s.home.trash} danger chevron={false} onPress={() => onTrash(item)} />
          </Card>
        </>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  title: { flex: 1 },
});
