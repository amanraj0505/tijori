import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Lock, SlidersHorizontal } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useSession, useVaultList } from '@/app/stores';
import type { ItemSummary, ItemType } from '@/core/model';
import { isRooted } from '@/services/device';
import * as session from '@/services/session';
import * as vault from '@/services/vault';
import { Banner, Button, Chip, Fab, FavoriteCard, IconButton, ItemRow, Logo, Screen, SearchField, Text, Wordmark } from '@/ui/components';
import { daysSince } from '@/ui/format';
import { haptic } from '@/ui/haptics';
import { useToast } from '@/ui/toastStore';
import { CHIP_TYPES, TEMPLATES, fieldDef } from './templates';
import { ItemActionsSheet } from './ItemActionsSheet';
import { TypePickerSheet } from './TypePickerSheet';

let rootDismissed = false;
let reminderDismissed = false;

function primaryLabel(t: ItemType): string {
  const def = TEMPLATES[t].fields.find(f => f.primaryCopy);
  return def ? fieldDef(t, def.key)!.label : 'Value';
}

export function HomeScreen({ navigation }: ScreenProps<'Home'>) {
  const { items, favorites, results, total, loaded, filter, query, setFilter, setQuery, refresh } = useVaultList();
  const { lastBackupAt, prefs } = useSession();
  const [picker, setPicker] = useState(false);
  const [rooted, setRooted] = useState(false);
  const [actionsFor, setActionsFor] = useState<ItemSummary | null>(null);
  const showMessage = useToast(st => st.showMessage);
  const [, force] = useState(0);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  useEffect(() => {
    isRooted().then(setRooted);
  }, []);

  const open = (id: string) => navigation.navigate('ItemDetail', { id });
  const holdFor = (item: ItemSummary) => () => {
    haptic.light();
    setActionsFor(item);
  };

  async function trash(item: ItemSummary) {
    setActionsFor(null);
    await vault.moveToTrash(item.id);
    await refresh();
    showMessage(s.home.movedToTrash(item.title), {
      label: s.home.undo,
      run: async () => {
        await vault.restoreFromTrash(item.id);
        refresh();
      },
    });
  }

  async function toggleFavorite(item: ItemSummary) {
    setActionsFor(null);
    await vault.setFavorite(item.id, !item.favorite);
    refresh();
  }
  const copyPrimary = (id: string) => async () => {
    const r = await vault.copyPrimary(id);
    refresh();
    return r;
  };

  const days = lastBackupAt ? daysSince(lastBackupAt, session.now()) : null;
  const remind =
    !reminderDismissed &&
    prefs?.backupReminderDays != null &&
    ((days !== null && days > prefs.backupReminderDays) || (days === null && total >= 5));

  const searching = query.trim().length > 0;
  const list: ItemSummary[] = searching ? results ?? [] : items;
  const empty = loaded && total === 0;

  const header = (
    <View>
      <View style={styles.header}>
        <View style={styles.brand}>
          <Logo size={30} />
          <Wordmark />
        </View>
        <IconButton testID="lock-now" icon={Lock} accessibilityLabel={s.home.lockNow} onPress={() => session.lock('manual')} />
        <IconButton testID="open-settings" icon={SlidersHorizontal} accessibilityLabel={s.home.settings} onPress={() => navigation.navigate('Settings')} />
      </View>
      {rooted && !rootDismissed ? (
        <View style={styles.block}>
          <Banner text={s.home.rootWarning} onDismiss={() => {
              rootDismissed = true;
              force(x => x + 1);
            }} />
        </View>
      ) : null}
      {remind ? (
        <View style={styles.block}>
          <Banner
            tone="brass"
            text={`${s.home.backupTitle} — ${days === null ? s.home.backupNever : s.home.backupDays(days)}`}
            onDismiss={() => {
              reminderDismissed = true;
              force(x => x + 1);
            }}
            action={<Button variant="secondary" title={s.home.backupNow} onPress={() => navigation.navigate('Backup')} />}
          />
        </View>
      ) : null}
      {empty ? null : (
        <>
          <View style={styles.block}>
            <SearchField value={query} onChangeText={setQuery} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipScroll}>
            <Chip label={s.home.all} active={filter === null} onPress={() => setFilter(null)} />
            {CHIP_TYPES.map(t => (
              <Chip key={t} label={TEMPLATES[t].chip} active={filter === t} onPress={() => setFilter(t)} />
            ))}
          </ScrollView>
          {!searching && filter === null && favorites.length > 0 ? (
            <View style={styles.block}>
              <Text variant="overline" style={styles.overline}>
                {s.home.favorites}
              </Text>
              <View style={styles.favGrid}>
                {favorites.slice(0, 6).map(f => (
                  <View key={f.id} style={styles.favCell}>
                    <FavoriteCard item={f} onPress={() => open(f.id)} onLongPress={holdFor(f)} />
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {searching ? null : (
            <Text variant="overline" style={[styles.overline, styles.block]}>
              {filter === null ? s.home.recent : s.home.allItems}
            </Text>
          )}
        </>
      )}
    </View>
  );

  return (
    <Screen padded={false}>
      {empty ? (
        <View style={styles.pad}>
          {header}
          <View style={styles.empty}>
            <Logo size={56} />
            <Text variant="title" center>
              {s.home.emptyTitle}
            </Text>
            <Text variant="body" center>
              {s.home.emptyBody}
            </Text>
            <View style={styles.emptyButtons}>
              <Button testID="add-first" title={s.home.addFirst} onPress={() => setPicker(true)} />
              <Button variant="secondary" title={s.home.importKeep} onPress={() => navigation.navigate('KeepImportWizard')} />
            </View>
          </View>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={i => i.id}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={15}
          windowSize={7}
          renderItem={({ item }) => (
            <ItemRow
              item={item}
              onPress={() => open(item.id)}
              onLongPress={holdFor(item)}
              onCopyPrimary={copyPrimary(item.id)}
              primaryLabel={primaryLabel(item.type)}
            />
          )}
          ListEmptyComponent={
            searching ? (
              <Text variant="body" center style={styles.noResults}>
                {s.home.noResults(query.trim())}
              </Text>
            ) : undefined
          }
          ListFooterComponent={
            list.length > 0 ? (
              <Text variant="labelSmall" center style={styles.holdHint}>
                {s.home.holdHint}
              </Text>
            ) : undefined
          }
        />
      )}
      {empty ? null : <Fab onPress={() => setPicker(true)} />}
      <ItemActionsSheet
        item={actionsFor}
        onClose={() => setActionsFor(null)}
        onEdit={it => {
          setActionsFor(null);
          navigation.navigate('ItemEdit', { id: it.id });
        }}
        onToggleFavorite={toggleFavorite}
        onTrash={trash}
      />
      <TypePickerSheet
        visible={picker}
        onClose={() => setPicker(false)}
        onPick={t => {
          setPicker(false);
          navigation.navigate('ItemEdit', { type: t });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  block: { marginTop: 12 },
  chipScroll: { marginTop: 14, marginHorizontal: -20 },
  chips: { gap: 8, paddingHorizontal: 20 },
  overline: { marginTop: 18, marginBottom: 10 },
  favGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  favCell: { width: '31%', flexGrow: 1, maxWidth: '33%' },
  listContent: { paddingHorizontal: 20, paddingBottom: 120 },
  noResults: { marginTop: 32 },
  holdHint: { marginTop: 20 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 40 },
  emptyButtons: { alignSelf: 'stretch', gap: 12, marginTop: 16 },
});

