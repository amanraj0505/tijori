import React from 'react';
import { Text as RNText, type TextProps } from 'react-native';
import { type, type TypeVariant } from '../theme';

export interface Props extends TextProps {
  variant?: TypeVariant;
  color?: string;
  center?: boolean;
}

/** Text mapped to the type tokens. Respects the system font scale (no fixed heights). */
export function Text({ variant = 'body', color, center, style, ...rest }: Props) {
  return (
    <RNText
      maxFontSizeMultiplier={2}
      style={[type[variant], color ? { color } : null, center ? { textAlign: 'center' } : null, style]}
      {...rest}
    />
  );
}
