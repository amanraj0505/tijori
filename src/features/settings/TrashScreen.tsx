import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { RotateCcw, Trash2 } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useVaultList } from '@/app/stores';
import * as session from '@/services/session';
import * as vault from '@/services/vault';
import { BottomSheet, Button, Card, Divider, ItemIconTile, ListRow, Screen, Text } from '@/ui/components';
import { relativeTime } from '@/ui/format';
import { haptic } from '@/ui/haptics';
import { useToast } from '@/ui/toastStore';
import { color } from '@/ui/tokens';
import { BackHeader } from './Header';

const DAY = 86_400_000;

/** Whole days until the purge-on-unlock removes it (spec §9.3). */
export function daysLeft(deletedAt: number, now: number): number {
  return Math.ceil((deletedAt + vault.TRASH_DAYS * DAY - now) / DAY);
}

/** "Recently deleted": restore, delete one for good, or empty the trash. Never decrypts. */
export function TrashScreen(_props: ScreenProps<'Trash'>) {
  const [items, setItems] = useState<vault.TrashedItem[] | null>(null);
  const [picked, setPicked] = useState<vault.TrashedItem | null>(null);
  const [confirm, setConfirm] = useState<'one' | 'all' | null>(null);
  const refreshList = useVaultList(st => st.refresh);
  const showMessage = useToast(st => st.showMessage);

  const load = useCallback(async () => {
    try {
      setItems(await vault.listTrash());
    } catch {
      setItems([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function restore(it: vault.TrashedItem) {
    setPicked(null);
    await vault.restoreFromTrash(it.id);
    haptic.light();
    showMessage(s.trash.restored(it.title));
    await Promise.all([load(), refreshList()]);
  }

  async function deleteOne() {
    const it = picked;
    setConfirm(null);
    setPicked(null);
    if (!it) {
      return;
    }
    await vault.deleteForever(it.id);
    showMessage(s.trash.gone);
    await load();
  }

  async function deleteAll() {
    setConfirm(null);
    await vault.emptyTrash();
    showMessage(s.trash.emptied);
    await load();
  }

  const now = session.now();
  const list = items ?? [];

  const header = (
    <View>
      <BackHeader title={s.trash.title} />
      <Text variant="body" style={styles.intro}>
        {s.trash.intro}
      </Text>
    </View>
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={list}
        keyExtractor={i => i.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        renderItem={({ item }) => (
          <Pressable
            testID={`trash-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${s.trash.left(daysLeft(item.deletedAt, now))}`}
            onPress={() => setPicked(item)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <ItemIconTile type={item.type} />
            <View style={styles.texts}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {item.title}
              </Text>
              <Text variant="label" numberOfLines={1}>
                {s.trash.deleted(relativeTime(item.deletedAt, now))} · {s.trash.left(daysLeft(item.deletedAt, now))}
              </Text>
            </View>
            <RotateCcw size={20} color={color.muted} strokeWidth={1.75} />
          </Pressable>
        )}
        ListEmptyComponent={
          items === null ? undefined : (
            <View style={styles.empty}>
              <Trash2 size={40} color={color.muted} strokeWidth={1.5} />
              <Text variant="title" center>
                {s.trash.emptyTitle}
              </Text>
              <Text variant="body" center>
                {s.trash.emptyBody}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          list.length > 0 ? (
            <View style={styles.footer}>
              <Button testID="empty-trash" variant="danger" icon={Trash2} title={s.trash.emptyTrash} onPress={() => setConfirm('all')} />
            </View>
          ) : undefined
        }
      />

      <BottomSheet visible={picked !== null && confirm === null} onClose={() => setPicked(null)} accessibilityLabel={picked?.title}>
        {picked ? (
          <>
            <View style={styles.sheetHead}>
              <ItemIconTile type={picked.type} />
              <View style={styles.texts}>
                <Text variant="heading" numberOfLines={1}>
                  {picked.title}
                </Text>
                <Text variant="label">{s.trash.left(daysLeft(picked.deletedAt, now))}</Text>
              </View>
            </View>
            <Card>
              <ListRow testID="trash-restore" icon={RotateCcw} title={s.trash.restore} chevron={false} onPress={() => restore(picked)} />
              <Divider />
              <ListRow testID="trash-delete" icon={Trash2} title={s.trash.deleteForever} danger chevron={false} onPress={() => setConfirm('one')} />
            </Card>
          </>
        ) : null}
      </BottomSheet>

      <BottomSheet visible={confirm !== null} onClose={() => setConfirm(null)}>
        <Text variant="heading">{confirm === 'all' ? s.trash.emptyTrash : s.trash.deleteForever}</Text>
        <Text variant="body" style={styles.sheetBody}>
          {confirm === 'all' ? s.trash.emptyTrashBody(list.length) : s.trash.deleteForeverBody}
        </Text>
        <View style={styles.sheetButtons}>
          <Button
            testID="trash-confirm"
            variant="danger"
            title={confirm === 'all' ? s.trash.emptyTrash : s.trash.deleteForever}
            onPress={confirm === 'all' ? deleteAll : deleteOne}
          />
          <Button
            variant="secondary"
            title={s.common.cancel}
            onPress={() => {
              setConfirm(null);
            }}
          />
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 60 },
  intro: { marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 64, borderBottomWidth: 1, borderBottomColor: color.divider },
  pressed: { opacity: 0.75 },
  texts: { flex: 1, gap: 2 },
  empty: { alignItems: 'center', gap: 12, marginTop: 64, paddingHorizontal: 12 },
  footer: { marginTop: 28 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  sheetBody: { marginTop: 8, marginBottom: 20 },
  sheetButtons: { gap: 12 },
});
