import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ChevronLeft, Star } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import type { ItemRecord, StoredField } from '@/core/model';
import * as session from '@/services/session';
import * as vault from '@/services/vault';
import { Button, Card, CardPhotoView, Divider, FieldRow, IconButton, ItemIconTile, Screen, Text } from '@/ui/components';
import { relativeTime } from '@/ui/format';
import { color } from '@/ui/tokens';
import { BULLETS, TEMPLATES, formatRevealed } from './templates';

export function ItemDetailScreen({ navigation, route }: ScreenProps<'ItemDetail'>) {
  const { id } = route.params;
  const [item, setItem] = useState<ItemRecord | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      vault
        .getItem(id)
        .then(it => live && setItem(it))
        .catch(() => navigation.goBack());
      return () => {
        live = false;
      };
    }, [id, navigation]),
  );

  if (!item) {
    return <Screen>{null}</Screen>;
  }
  const t = TEMPLATES[item.type];
  const order = t.fields.map(f => f.key);
  const rank = (f: StoredField) => (f.custom ? 999 : order.indexOf(f.key));
  const filled = [...item.fields].filter(f => f.value).sort((a, b) => rank(a) - rank(b));
  const fields = filled.filter(f => f.kind !== 'image');
  const photos = filled.filter(f => f.kind === 'image');

  async function toggleFav() {
    if (!item) {
      return;
    }
    await vault.setFavorite(item.id, !item.favorite);
    setItem({ ...item, favorite: !item.favorite });
  }

  const display = (f: StoredField) => (f.sensitive ? f.mask ?? BULLETS : f.value);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon={ChevronLeft} accessibilityLabel={s.detail.back} onPress={() => navigation.goBack()} />
        <View style={styles.flex} />
        <IconButton
          testID="favorite"
          icon={Star}
          accessibilityLabel={item.favorite ? s.detail.unfavorite : s.detail.favorite}
          selected={item.favorite}
          tint={item.favorite ? color.brass : undefined}
          fill={item.favorite ? color.brass : undefined}
          onPress={toggleFav}
        />
        <Button testID="edit-item" variant="secondary" title={s.detail.edit} onPress={() => navigation.navigate('ItemEdit', { id: item.id })} style={styles.editBtn} />
      </View>
      <View style={styles.hero}>
        <ItemIconTile type={item.type} size="detail" />
        <Text variant="titleLarge" accessibilityRole="header">
          {item.title}
        </Text>
        <Text variant="label">{s.detail.edited(t.label, relativeTime(item.updatedAt, session.now()))}</Text>
      </View>
      {fields.length > 0 ? (
        <Card>
          {fields.map((f, i) => (
            <View key={f.key}>
              {i > 0 ? <Divider /> : null}
              <FieldRow
                label={f.label}
                display={display(f)}
                sensitive={f.sensitive}
                mono={f.kind === 'number' || (item.type === 'bank' && f.key === 'ifsc')}
                multiline={f.kind === 'multiline'}
                onCopy={() => vault.copyField(item.id, f.key)}
                onReveal={f.sensitive ? () => vault.revealField(item.id, f.key) : undefined}
                formatRevealed={v => formatRevealed(item.type, f.key, v)}
              />
            </View>
          ))}
        </Card>
      ) : null}
      {photos.length > 0 ? (
        <Card style={[styles.photos, fields.length === 0 && styles.photosFirst]}>
          <Text variant="label">{item.type === 'card' ? s.scan.photos : s.photo.photos}</Text>
          {photos.map(f => (
            <CardPhotoView
              key={f.key}
              label={f.key === 'backImage' ? s.scan.back : f.key === 'frontImage' ? s.scan.front : f.label}
              hiddenLabel={s.scan.tapToView}
              shape={f.custom ? 'photo' : 'card'}
              onReveal={() => vault.revealField(item.id, f.key)}
            />
          ))}
        </Card>
      ) : null}
      {fields.some(f => f.sensitive) ? (
        <Text variant="label" center style={styles.footer}>
          {s.detail.footer}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  flex: { flex: 1 },
  editBtn: { minHeight: 44, paddingVertical: 0, paddingHorizontal: 16 },
  hero: { gap: 8, marginTop: 8, marginBottom: 22 },
  footer: { marginTop: 16 },
  photos: { marginTop: 16, padding: 16, gap: 16 },
  photosFirst: { marginTop: 0 },
});
