import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ChevronLeft } from 'lucide-react-native';
import { s } from '@/app/strings';
import { IconButton, Text } from '@/ui/components';

export function BackHeader({ title, hideBack }: { title: string; hideBack?: boolean }) {
  const nav = useNavigation();
  return (
    <View>
      <View style={styles.row}>
        {hideBack ? <View style={{ height: 44 }} /> : <IconButton icon={ChevronLeft} accessibilityLabel={s.common.back} onPress={() => nav.goBack()} />}
      </View>
      <Text variant="title" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
    </View>
  );
}

export function Section({ title }: { title: string }) {
  return (
    <Text variant="overline" style={styles.section}>
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 12 },
  title: { marginBottom: 8 },
  section: { marginTop: 22, marginBottom: 10 },
});
