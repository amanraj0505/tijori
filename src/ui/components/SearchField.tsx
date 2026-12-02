import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { color, font, icon, radius } from '../tokens';

interface Props {
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
}

export function SearchField({ value, onChangeText, placeholder = 'Search logins, banks, cards…' }: Props) {
  return (
    <View style={styles.box}>
      <Search size={icon.row} color={color.muted} strokeWidth={icon.stroke} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.placeholder}
        style={styles.input}
        autoCorrect={false}
        autoCapitalize="none"
        importantForAutofill="no"
        accessibilityLabel="Search"
        returnKeyType="search"
        maxFontSizeMultiplier={2}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChangeText('')}>
          <X size={18} color={color.muted} strokeWidth={icon.stroke} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 52,
    borderRadius: radius.button,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  input: { flex: 1, color: color.text, fontFamily: font.inter, fontSize: 16, paddingVertical: 12 },
});
