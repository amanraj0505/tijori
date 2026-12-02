import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ScreenProps } from '@/app/navTypes';
import { runCalibration, runDbChecks, runVectors, setClockOffsetDays } from '@/services/devSelfTest';
import { setScreenSecure } from '@/services/device';
import { Button, Card, Divider, ListRow, Screen, Switch, Text } from '@/ui/components';
import { color } from '@/ui/tokens';
import { BackHeader, Section } from '../settings/Header';

type Row = { name: string; ok: boolean; detail: string };

/** Debug builds only (7 taps on the version in About). */
export function DevSelfTestScreen(_p: ScreenProps<'DevSelfTest'>) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [calib, setCalib] = useState<string>('');
  const [offset, setOffset] = useState(false);
  const [secure, setSecure] = useState(true);

  async function runAll() {
    setBusy(true);
    setRows([]);
    try {
      const v = await runVectors();
      const out: Row[] = v.map(r => ({ name: r.name, ok: r.ok, detail: `${r.ms} ms` }));
      setRows([...out]);
      const c = await runCalibration();
      setCalib(
        `chosen ${c.params.memoryKiB} KiB · t=${c.params.iterations} · p=${c.params.parallelism} → ${c.finalMs} ms\n` +
          c.trials.map(t => `${t.memoryKiB} KiB: ${t.ms} ms`).join('\n'),
      );
      out.push({ name: 'Argon2 calibration in 400–1000 ms', ok: c.finalMs >= 400 && c.finalMs <= 1000, detail: `${c.finalMs} ms` });
      setRows([...out]);
      out.push(...(await runDbChecks()));
      setRows([...out]);
    } catch (e) {
      setRows(r => [...r, { name: 'Self-test crashed', ok: false, detail: String((e as { code?: string }).code ?? 'error') }]);
    } finally {
      setBusy(false);
    }
  }

  const passed = rows.filter(r => r.ok).length;
  return (
    <Screen scroll>
      <BackHeader title="Crypto self-test" />
      <Button testID="run-selftest" title="Run all checks" onPress={runAll} loading={busy} />
      {rows.length ? (
        <Text variant="bodyStrong" style={styles.sum} testID="selftest-summary" color={passed === rows.length ? color.brass : color.alert}>
          {passed} / {rows.length} passed
        </Text>
      ) : null}
      <Card>
        {rows.map((r, i) => (
          <View key={i}>
            {i > 0 ? <Divider /> : null}
            <ListRow title={`${r.ok ? '✓' : '✗'} ${r.name}`} subtitle={r.detail} chevron={false} danger={!r.ok} />
          </View>
        ))}
      </Card>
      {calib ? (
        <>
          <Section title="Argon2 calibration" />
          <Card style={styles.pad}>
            <Text variant="secret">{calib}</Text>
          </Card>
        </>
      ) : null}
      <Section title="Debug toggles" />
      <Card>
        <ListRow
          title="Clock +8 days (re-auth policy)"
          chevron={false}
          trailing={<Switch value={offset} onValueChange={v => {
                setOffset(v);
                setClockOffsetDays(v ? 8 : 0);
              }} accessibilityLabel="Clock offset" />}
        />
        <Divider />
        <ListRow
          title="FLAG_SECURE (debug only)"
          subtitle="Release builds ignore this toggle"
          chevron={false}
          trailing={<Switch value={secure} onValueChange={v => {
                setSecure(v);
                setScreenSecure(v);
              }} accessibilityLabel="FLAG_SECURE" />}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ sum: { marginVertical: 14 }, pad: { padding: 16 } });
