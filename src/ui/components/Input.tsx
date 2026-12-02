import React, { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { color, font, radius } from '../tokens';
import { IconButton } from './IconButton';
import { Text } from './Text';

interface Props extends TextInputProps {
  label?: string;
  secret?: boolean;
  mono?: boolean;
  warning?: string | null;
  error?: string | null;
  trailing?: React.ReactNode;
}

/**
 * Text input. Secret inputs: no autofill, no suggestions, keyboard learning off
 * (visible-password + IME_FLAG_NO_PERSONALIZED_LEARNING via importantForAutofill/autoComplete off).
 */
export function Input({ label, secret, mono, warning, error, trailing, style, multiline, ...rest }: Props) {
  const [shown, setShown] = useState(false);
  const hidden = secret && !shown;
  return (
    <View style={styles.wrap}>
      {label ? <Text variant="label">{label}</Text> : null}
      <View style={[styles.box, error ? { borderColor: color.alert } : null, multiline ? styles.multi : null]}>
        <TextInput
          placeholderTextColor={color.placeholder}
          secureTextEntry={hidden}
          autoCorrect={false}
          autoComplete="off"
          importantForAutofill="no"
          spellCheck={false}
          autoCapitalize={secret ? 'none' : rest.autoCapitalize}
          multiline={multiline}
          maxFontSizeMultiplier={2}
          accessibilityLabel={label}
          style={[styles.input, (mono || secret) && styles.mono, multiline && { textAlignVertical: 'top', minHeight: 96 }, style]}
          {...rest}
        />
        {secret ? (
          <IconButton ghost icon={shown ? EyeOff : Eye} accessibilityLabel={shown ? `Hide ${label ?? 'value'}` : `Show ${label ?? 'value'}`} onPress={() => setShown(s => !s)} />
        ) : null}
        {trailing}
      </View>
      {error ? (
        <Text variant="labelSmall" color={color.alert} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : warning ? (
        <Text variant="labelSmall" color={color.warn} accessibilityLiveRegion="polite">
          {warning}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  box: {
    minHeight: 52,
    borderRadius: radius.input,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 4,
  },
  multi: { alignItems: 'flex-start', paddingTop: 4 },
  input: { flex: 1, color: color.text, fontFamily: font.inter, fontSize: 16, paddingVertical: 12 },
  mono: { fontFamily: font.mono },
});
