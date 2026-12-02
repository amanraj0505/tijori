import React from 'react';
import { Text } from './Text';

/** Masks/secrets/numbers always use the secret (monospace) font. */
export function MaskedText({ value, revealed, numberOfLines }: { value: string; revealed?: boolean; numberOfLines?: number }) {
  return (
    <Text variant="secret" numberOfLines={numberOfLines} selectable={false} accessibilityLabel={revealed ? undefined : 'Hidden'}>
      {value}
    </Text>
  );
}
