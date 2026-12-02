import React from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, space } from '../tokens';

interface Props {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  footer?: React.ReactNode;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  keyboardShouldPersistTaps?: 'always' | 'handled' | 'never';
}

/** Ink background, safe-area padding, 20 px horizontal padding. */
export function Screen({ children, scroll, padded = true, footer, style, contentStyle, keyboardShouldPersistTaps = 'handled' }: Props) {
  const insets = useSafeAreaInsets();
  const pad = padded ? { paddingHorizontal: space.screen } : null;
  return (
    <View style={[styles.root, { paddingTop: insets.top }, style]}>
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[pad, { paddingBottom: footer ? space.l : insets.bottom + space.xxl }, contentStyle]}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, pad, contentStyle]}>{children}</View>
      )}
      {footer ? <View style={[pad, { paddingBottom: insets.bottom + space.l, paddingTop: space.s }]}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ink },
  flex: { flex: 1 },
});
