import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RefreshCw } from 'lucide-react-native';
import { s } from '@/app/strings';
import { copyGenerated, secureRandom } from '@/services/device';
import { Button, Card, Divider, SegmentedControl, Slider, StrengthBar, Switch, Text, useCopyConfirm } from '@/ui/components';
import { color, font } from '@/ui/tokens';
import {
  DEFAULT_PASSPHRASE,
  DEFAULT_RANDOM,
  charClass,
  generatePassphrase,
  generatePassword,
  passphraseEntropyBits,
  randomEntropyBits,
  scoreCaption,
  type RandomOptions,
} from './generator';
import { generatedScore } from './strength';

type Mode = 'random' | 'passphrase';

/** Shared by the Generator screen and the sheet inside ItemEdit. */
export function GeneratorPanel({ onUse }: { onUse?: (value: string) => void }) {
  const [mode, setMode] = useState<Mode>('random');
  const [opts, setOpts] = useState<RandomOptions>(DEFAULT_RANDOM);
  const [words, setWords] = useState(DEFAULT_PASSPHRASE.words);
  const [value, setValue] = useState('');

  const regenerate = useCallback(() => {
    setValue(mode === 'random' ? generatePassword(opts, secureRandom) : generatePassphrase({ words }, secureRandom));
  }, [mode, opts, words]);
  useEffect(regenerate, [regenerate]);
  useEffect(() => () => setValue(''), []);

  const bits = mode === 'random' ? randomEntropyBits(opts) : passphraseEntropyBits({ words });
  const score = useMemo(() => (value ? generatedScore(value, bits) : 0), [value, bits]);
  const caption = s.generator.caption(scoreCaption(score), mode === 'random' ? value.length : words, mode === 'random' ? 'characters' : 'words');
  const { confirmed, trigger } = useCopyConfirm(useCallback(() => copyGenerated(value), [value]));

  return (
    <View style={styles.wrap}>
      <Card style={styles.valueCard}>
        <Text style={styles.value} accessibilityLabel={`Generated password: ${value.split('').join(' ')}`} selectable={false}>
          {[...value].map((c, i) => {
            const k = charClass(c);
            return (
              <Text key={i} style={[styles.value, { color: k === 'digit' ? color.brass : k === 'symbol' ? color.symbol : color.text }]}>
                {c}
              </Text>
            );
          })}
        </Text>
        <StrengthBar score={score} caption={caption} />
      </Card>
      <SegmentedControl<Mode>
        options={[
          { value: 'random', label: s.generator.random },
          { value: 'passphrase', label: s.generator.passphrase },
        ]}
        value={mode}
        onChange={setMode}
      />
      <Card>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="bodyStrong">{mode === 'random' ? s.generator.length : s.generator.words}</Text>
            <Text variant="secret" color={color.brass}>
              {mode === 'random' ? opts.length : words}
            </Text>
          </View>
          {mode === 'random' ? (
            <Slider min={8} max={64} value={opts.length} onChange={v => setOpts(o => ({ ...o, length: v }))} accessibilityLabel={s.generator.length} />
          ) : (
            <Slider min={3} max={10} value={words} onChange={setWords} accessibilityLabel={s.generator.words} />
          )}
        </View>
        {mode === 'random' ? (
          <>
            <Divider />
            <ToggleRow label={s.generator.upper} value={opts.upper} onChange={v => setOpts(o => ({ ...o, upper: v }))} />
            <Divider />
            <ToggleRow label={s.generator.numbers} value={opts.digits} onChange={v => setOpts(o => ({ ...o, digits: v }))} />
            <Divider />
            <ToggleRow label={s.generator.symbols} value={opts.symbols} onChange={v => setOpts(o => ({ ...o, symbols: v }))} />
            <Divider />
            <ToggleRow label={s.generator.lookAlikes} hint={s.generator.lookAlikesHint} value={opts.avoidLookAlikes} onChange={v => setOpts(o => ({ ...o, avoidLookAlikes: v }))} />
          </>
        ) : null}
      </Card>
      <View style={styles.actions}>
        <Button variant="secondary" icon={RefreshCw} title={s.generator.again} onPress={regenerate} style={styles.again} />
        <Button
          testID="generator-primary"
          title={onUse ? s.generator.use : confirmed ? 'Copied' : s.generator.copy}
          onPress={() => (onUse ? onUse(value) : trigger())}
          style={styles.primary}
        />
      </View>
    </View>
  );
}

function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <View style={styles.toggleText}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? <Text variant="label" style={{ fontFamily: font.mono }}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  valueCard: { padding: 20, gap: 18 },
  value: { fontFamily: font.monoMedium, fontSize: 27, lineHeight: 36 },
  sliderRow: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: 56, gap: 12 },
  toggleText: { flex: 1 },
  actions: { flexDirection: 'row', gap: 12 },
  again: { flex: 1 },
  primary: { flex: 2 },
});
