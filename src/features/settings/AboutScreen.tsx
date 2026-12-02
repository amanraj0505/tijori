import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { appVersion, isDebugBuild } from '@/services/device';
import { Card, Divider, ListRow, Logo, Screen, Text, Wordmark } from '@/ui/components';
import { color } from '@/ui/tokens';
import { BackHeader, Section } from './Header';
import { LICENCES } from './licences';

export function AboutScreen({ navigation }: ScreenProps<'About'>) {
  const [version, setVersion] = useState('');
  const [debug, setDebug] = useState(false);
  const taps = useRef(0);
  useEffect(() => {
    appVersion().then(setVersion);
    isDebugBuild().then(setDebug);
  }, []);

  function tapVersion() {
    // 7 taps on the version → crypto self-test (debug builds only).
    if (!__DEV__ || !debug) {
      return;
    }
    taps.current += 1;
    if (taps.current >= 7) {
      taps.current = 0;
      navigation.navigate('DevSelfTest');
    }
  }

  return (
    <Screen scroll>
      <BackHeader title={s.about.title} />
      <View style={styles.brand}>
        <Logo size={56} />
        <Wordmark large />
        <Text variant="body" center>
          {s.brandLine}
        </Text>
        <Pressable onPress={tapVersion} accessibilityRole="text" hitSlop={12} testID="about-version">
          <Text variant="label">{s.about.version(version)}</Text>
        </Pressable>
      </View>
      <Card>
        <View style={styles.offline}>
          <WifiOff size={20} color={color.brass} strokeWidth={1.75} />
          <Text variant="body" style={{ flex: 1 }}>
            {s.about.offline}
          </Text>
        </View>
      </Card>
      {__DEV__ && debug ? (
        <>
          <Section title="Developer" />
          <Card>
            <ListRow title="Component gallery" onPress={() => navigation.navigate('DevGallery')} />
            <Divider />
            <ListRow title="Crypto self-test" onPress={() => navigation.navigate('DevSelfTest')} />
          </Card>
        </>
      ) : null}
      <Section title={s.about.licences} />
      <Card>
        {LICENCES.map((l, i) => (
          <View key={l.name}>
            {i > 0 ? <Divider /> : null}
            <ListRow title={l.name} subtitle={[l.licence, l.note].filter(Boolean).join(' · ')} chevron={false} />
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: 8, marginVertical: 20 },
  offline: { flexDirection: 'row', gap: 12, padding: 16, alignItems: 'flex-start' },
});
