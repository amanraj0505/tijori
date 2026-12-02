import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Download, Lock, SlidersHorizontal } from 'lucide-react-native';
import type { ScreenProps } from '@/app/navTypes';
import { ITEM_TYPES, type ItemSummary } from '@/core/model';
import {
  Banner,
  BottomSheet,
  Button,
  Card,
  Checkbox,
  Chip,
  Divider,
  FavoriteCard,
  FieldRow,
  IconButton,
  Input,
  ItemIconTile,
  ItemRow,
  Logo,
  MaskedText,
  ProgressSteps,
  Screen,
  SearchField,
  SegmentedControl,
  Slider,
  StrengthBar,
  Switch,
  Text,
  Wordmark,
} from '@/ui/components';
import { useToast } from '@/ui/toastStore';
import { color, typeTint } from '@/ui/tokens';
import { BackHeader, Section } from '../settings/Header';

const fake: ItemSummary = { id: 'x', type: 'bank', title: 'SBI Savings', subtitle: '•••• 9012 · SBIN0001234', favorite: true, lastUsedAt: null, updatedAt: 0 };
const demoCopy = async () => ({ label: 'Password', seconds: 30 });

/** Dev-only "Storybook-lite": every Section 6.6 component on one screen. */
export function DevGalleryScreen(_p: ScreenProps<'DevGallery'>) {
  const [sw, setSw] = useState(true);
  const [seg, setSeg] = useState<'a' | 'b'>('a');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState(false);
  const [len, setLen] = useState(20);
  const [chk, setChk] = useState(false);
  const showCopy = useToast(st => st.showCopy);
  return (
    <Screen scroll>
      <BackHeader title="Component gallery" />
      <Section title="Colour tokens" />
      <View style={styles.swatches}>
        {Object.entries(color).map(([k, v]) => (
          <View key={k} style={styles.swatch}>
            <View style={[styles.chip, { backgroundColor: v }]} />
            <Text variant="labelSmall">{k}</Text>
          </View>
        ))}
        {Object.entries(typeTint).map(([k, v]) => (
          <View key={k} style={styles.swatch}>
            <View style={[styles.chip, { backgroundColor: v }]} />
            <Text variant="labelSmall">{k}</Text>
          </View>
        ))}
      </View>
      <Section title="Type" />
      <Text variant="display">Display 30</Text>
      <Text variant="title">Title 26</Text>
      <Text variant="heading">Heading 19</Text>
      <Text variant="body">Body 16 — field values and copy</Text>
      <Text variant="bodyStrong">Body strong</Text>
      <Text variant="label">Label 13</Text>
      <Text variant="overline">Overline</Text>
      <MaskedText value="•••• 4242" />
      <Text variant="secretLarge">A7K2 9QXM</Text>
      <Section title="Logo" />
      <View style={styles.row}>
        <Logo size={64} />
        <Logo size={30} />
        <View style={{ backgroundColor: color.brass, borderRadius: 12, padding: 6 }}>
          <Logo size={40} variant="mono" />
        </View>
        <Wordmark />
      </View>
      <Section title="Buttons" />
      <View style={styles.col}>
        <Button title="Primary" onPress={() => {}} />
        <Button variant="secondary" icon={Download} title="Secondary" onPress={() => {}} />
        <Button variant="danger" title="Danger" subtitle="Unencrypted" onPress={() => {}} />
        <Button title="Loading" loading />
        <View style={styles.row}>
          <IconButton icon={Lock} accessibilityLabel="Lock" />
          <IconButton icon={SlidersHorizontal} accessibilityLabel="Settings" />
          <IconButton ghost icon={SlidersHorizontal} accessibilityLabel="Ghost" />
        </View>
      </View>
      <Section title="Inputs" />
      <View style={styles.col}>
        <SearchField value={q} onChangeText={setQ} />
        <Input label="Password" secret value="hunter2" onChangeText={() => {}} />
        <Input label="IFSC" value="SBIN01" onChangeText={() => {}} warning="IFSC is usually 4 letters, 0, then 6 letters or digits" />
        <View style={styles.row}>
          <Chip label="All" active />
          <Chip label="Logins" />
          <Chip label="Bank" />
        </View>
        <View style={styles.row}>
          <Switch value={sw} onValueChange={setSw} accessibilityLabel="Demo switch" />
          <Switch value={!sw} onValueChange={v => setSw(!v)} accessibilityLabel="Demo switch 2" />
        </View>
        <SegmentedControl options={[{ value: 'a', label: 'Random' }, { value: 'b', label: 'Passphrase' }]} value={seg} onChange={setSeg} />
        <Slider min={8} max={64} value={len} onChange={setLen} accessibilityLabel="Length" />
        <Checkbox checked={chk} onChange={setChk} label="I've written it down" />
        <StrengthBar score={3} caption="Strong · 20 characters" />
        <ProgressSteps total={4} current={3} />
      </View>
      <Section title="Rows & cards" />
      <View style={styles.row}>
        {ITEM_TYPES.map(t => (
          <ItemIconTile key={t} type={t} />
        ))}
      </View>
      <View style={{ height: 12 }} />
      <Card>
        <FieldRow label="Username" display="aman@example.com" onCopy={demoCopy} />
        <Divider />
        <FieldRow label="Password" display="••••••••••••" sensitive onCopy={demoCopy} onReveal={async () => 'correct-horse'} />
      </Card>
      <ItemRow item={fake} onPress={() => {}} onCopyPrimary={demoCopy} primaryLabel="Account number" />
      <View style={[styles.row, { marginTop: 12 }]}>
        <View style={{ flex: 1 }}>
          <FavoriteCard item={fake} onPress={() => {}} />
        </View>
        <View style={{ flex: 1 }}>
          <FavoriteCard item={{ ...fake, type: 'login', title: 'Gmail', subtitle: 'aman@example.com' }} onPress={() => {}} />
        </View>
        <View style={{ flex: 1 }}>
          <FavoriteCard item={{ ...fake, type: 'wifi', title: 'Home', subtitle: 'WPA2' }} onPress={() => {}} />
        </View>
      </View>
      <Section title="Feedback" />
      <View style={styles.col}>
        <Banner text="Don't photograph it or save it in Notes, Keep or WhatsApp." />
        <Button variant="secondary" title="Show copy toast" onPress={() => showCopy('Password', 24)} />
        <Button variant="secondary" title="Open bottom sheet" onPress={() => setSheet(true)} />
      </View>
      <BottomSheet visible={sheet} onClose={() => setSheet(false)}>
        <Text variant="heading">Bottom sheet</Text>
        <Text variant="body">Surface, top radius 28, grab handle, scrim.</Text>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 72, gap: 4 },
  chip: { height: 32, borderRadius: 8, borderWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  col: { gap: 12 },
});
