import React from 'react';
import { Check } from 'lucide-react-native';
import { BottomSheet, Card, Divider, ListRow, Text } from '@/ui/components';
import { color } from '@/ui/tokens';
import { View } from 'react-native';

export function OptionSheet<T extends number | null>({
  visible,
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onPick: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={title}>
      <Text variant="heading" style={{ marginBottom: 14 }}>
        {title}
      </Text>
      <Card>
        {options.map((o, i) => (
          <View key={String(o.value)}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              title={o.label}
              chevron={false}
              onPress={() => onPick(o.value)}
              trailing={o.value === value ? <Check size={20} color={color.brass} strokeWidth={2} /> : null}
            />
          </View>
        ))}
      </Card>
    </BottomSheet>
  );
}
