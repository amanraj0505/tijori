import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { FolderOpen } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useVaultList } from '@/app/stores';
import type { PlainField } from '@/core/model';
import { pickKeepFolder, saveAsNote, saveSuggestion, type KeepEntry } from '@/services/keepImport';
import { Banner, Button, Card, Checkbox, Input, ItemIconTile, Screen, Text } from '@/ui/components';
import { color, font, radius } from '@/ui/tokens';
import { TEMPLATES } from '../vault/templates';
import { BackHeader } from '../settings/Header';

type Phase = 'intro' | 'review' | 'cleanup';

export function KeepImportWizardScreen({ navigation }: ScreenProps<'KeepImportWizard'>) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [entries, setEntries] = useState<KeepEntry[]>([]);
  const [index, setIndex] = useState(0);
  const [title, setTitle] = useState('');
  const [fields, setFields] = useState<PlainField[]>([]);
  const [stats, setStats] = useState({ added: 0, skipped: 0 });
  const [includeTrashed, setIncludeTrashed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<boolean[]>(s.keep.cleanup.map(() => false));
  const refresh = useVaultList(st => st.refresh);

  function load(i: number, list: KeepEntry[] = entries) {
    const e = list[i];
    if (!e) {
      setEntries([]); // drop plaintext notes from memory
      setPhase('cleanup');
      refresh();
      return;
    }
    setIndex(i);
    setTitle(e.suggestion.title);
    setFields(e.suggestion.fields.map(f => ({ ...f })));
  }

  async function pick() {
    setBusy(true);
    setError(null);
    try {
      const list = await pickKeepFolder({ includeTrashed });
      if (list.length === 0) {
        setError(s.keep.none);
      } else {
        setEntries(list);
        setPhase('review');
        load(0, list);
      }
    } catch (e) {
      if ((e as { code?: string }).code !== 'CANCELLED') {
        setError(s.keep.none);
      }
    } finally {
      setBusy(false);
    }
  }

  async function act(kind: 'suggested' | 'note' | 'skip') {
    const e = entries[index];
    if (!e) {
      return;
    }
    setBusy(true);
    try {
      if (kind === 'suggested') {
        await saveSuggestion({ ...e.suggestion, title: title.trim() || e.suggestion.title, fields });
      } else if (kind === 'note') {
        await saveAsNote(e.note, title.trim());
      }
      setStats(st => (kind === 'skip' ? { ...st, skipped: st.skipped + 1 } : { ...st, added: st.added + 1 }));
      load(index + 1);
    } finally {
      setBusy(false);
    }
  }

  if (phase === 'intro') {
    return (
      <Screen scroll footer={<Button testID="keep-pick" icon={FolderOpen} title={s.keep.pick} onPress={pick} loading={busy} />}>
        <BackHeader title={s.keep.title} />
        <View style={styles.gap}>
          <Text variant="body">{s.keep.intro}</Text>
          <Checkbox checked={includeTrashed} onChange={setIncludeTrashed} label={s.keep.includeTrashed} />
          {error ? (
            <Text variant="label" color={color.alert}>
              {error}
            </Text>
          ) : null}
        </View>
      </Screen>
    );
  }

  if (phase === 'cleanup') {
    const all = checks.every(Boolean);
    return (
      <Screen scroll footer={<Button testID="keep-done" title={s.keep.done} disabled={!all} onPress={() => navigation.popToTop()} />}>
        <BackHeader title={s.keep.cleanupTitle} />
        <View style={styles.gap}>
          <Text variant="bodyStrong" testID="keep-summary">
            {s.keep.summary(stats.added, stats.skipped)}
          </Text>
          <Banner text={s.keep.cleanupBody} />
          {s.keep.cleanup.map((c, i) => (
            <Checkbox key={c} checked={checks[i]!} onChange={v => setChecks(cs => cs.map((x, j) => (j === i ? v : x)))} label={c} />
          ))}
        </View>
      </Screen>
    );
  }

  const e = entries[index]!;
  const t = TEMPLATES[e.suggestion.type];
  return (
    <Screen
      scroll
      footer={
        <View style={styles.actions}>
          <Button testID="keep-save-suggested" title={s.keep.saveSuggested} onPress={() => act('suggested')} loading={busy} />
          <View style={styles.row}>
            <Button variant="secondary" title={s.keep.saveNote} onPress={() => act('note')} disabled={busy} style={styles.flex} />
            <Button variant="secondary" title={s.keep.skip} onPress={() => act('skip')} disabled={busy} style={styles.skip} />
          </View>
        </View>
      }
    >
      <BackHeader title={s.keep.title} />
      <Text variant="bodyStrong" style={styles.progress}>
        {s.keep.progress(index + 1, entries.length)}
      </Text>
      <Text variant="overline" style={styles.section}>
        {s.keep.original}
      </Text>
      <View style={styles.original}>
        <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
          {e.note.title ? <Text style={[styles.mono, { color: color.text }]}>{e.note.title}</Text> : null}
          <Text style={styles.mono}>{e.note.text}</Text>
        </ScrollView>
      </View>
      <Text variant="overline" style={styles.section}>
        {s.keep.suggested}
      </Text>
      <Card style={styles.suggestHead}>
        <ItemIconTile type={e.suggestion.type} />
        <View style={styles.flex}>
          <Text variant="bodyStrong">{t.label}</Text>
          <Text variant="label">
            {e.suggestion.confidence} confidence · {e.suggestion.reason}
          </Text>
        </View>
      </Card>
      <View style={styles.gap}>
        <Input label={s.edit.name} value={title} onChangeText={setTitle} />
        {fields.map((f, i) =>
          f.value || f.sensitive ? (
            <Input
              key={f.key}
              label={f.label}
              value={f.value}
              secret={f.sensitive && f.kind !== 'multiline'}
              mono={f.sensitive || f.kind === 'number'}
              multiline={f.kind === 'multiline'}
              onChangeText={v => setFields(fs => fs.map((x, j) => (j === i ? { ...x, value: v } : x)))}
            />
          ) : null,
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 14, marginTop: 8 },
  progress: { marginTop: 4 },
  section: { marginTop: 18, marginBottom: 8 },
  original: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.input, padding: 14 },
  mono: { fontFamily: font.mono, fontSize: 13, lineHeight: 19, color: color.textSoft },
  suggestHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 6 },
  flex: { flex: 1 },
  actions: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  skip: { flex: 0.6 },
});
