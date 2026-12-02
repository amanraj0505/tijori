import React, { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { CopyToast } from '@/ui/components';
import { color } from '@/ui/tokens';
import { bootstrap } from './bootstrap';
import { LockGate } from './LockGate';

const navTheme: Theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: color.ink, card: color.ink, text: color.text, border: color.line, primary: color.brass },
};

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    bootstrap().finally(() => setReady(true));
  }, []);
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" />
        {ready ? (
          <NavigationContainer theme={navTheme}>
            <LockGate />
          </NavigationContainer>
        ) : (
          <View style={styles.root} />
        )}
        <CopyToast />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: color.ink } });
