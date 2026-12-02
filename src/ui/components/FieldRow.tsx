import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { color } from '../tokens';
import { CopyButton, useCopyConfirm, type CopyFn } from './CopyButton';
import { IconButton } from './IconButton';
import { MaskedText } from './MaskedText';
import { Text } from './Text';

const REVEAL_MS = 30_000;

interface Props {
  label: string;
  /** Plain value for non-sensitive fields, or the mask for sensitive ones. */
  display: string;
  sensitive?: boolean;
  mono?: boolean;
  multiline?: boolean;
  onCopy: CopyFn;
  /** Decrypts on demand (sensitive only). */
  onReveal?: () => Promise<string>;
  formatRevealed?: (v: string) => string;
}

/**
 * Tap row = copy. Eye = reveal until toggled, blur or 30 s. Long-press (≥350 ms) = reveal while
 * held. The revealed string lives only in this component's state and is dropped on hide/unmount.
 */
export function FieldRow({ label, display, sensitive, mono, multiline, onCopy, onReveal, formatRevealed }: Props) {
  const { confirmed, trigger } = useCopyConfirm(onCopy);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [mode, setMode] = useState<'none' | 'toggle' | 'hold'>('none');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    setRevealed(null);
    setMode('none');
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') {
        hide();
      }
    });
    return () => {
      sub.remove();
      hide();
    };
  }, [hide]);

  const reveal = useCallback(
    async (m: 'toggle' | 'hold') => {
      if (!onReveal) {
        return;
      }
      try {
        const v = await onReveal();
        setRevealed(formatRevealed ? formatRevealed(v) : v);
        setMode(m);
        if (timer.current) {
          clearTimeout(timer.current);
        }
        timer.current = setTimeout(hide, REVEAL_MS);
      } catch {
        hide();
      }
    },
    [onReveal, formatRevealed, hide],
  );

  const shown = revealed ?? display;
  const useMono = mono || sensitive;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${sensitive && !revealed ? 'Hidden' : shown}`}
      accessibilityHint={sensitive ? 'Tap to copy. Press and hold to reveal.' : 'Tap to copy'}
      onPress={trigger}
      onLongPress={sensitive ? () => reveal('hold') : undefined}
      delayLongPress={350}
      onPressOut={() => {
        if (mode === 'hold') {
          hide();
        }
      }}
      style={({ pressed }) => [styles.row, confirmed && styles.confirmed, pressed && styles.pressed]}
    >
      <View style={styles.texts}>
        <Text variant="labelSmall">{label}</Text>
        {useMono ? (
          <MaskedText value={shown} revealed={!!revealed} numberOfLines={multiline && revealed ? undefined : multiline ? 3 : 2} />
        ) : (
          <Text variant="body" color={color.text} numberOfLines={multiline ? undefined : 3}>
            {shown}
          </Text>
        )}
      </View>
      <View style={styles.actions}>
        {sensitive && onReveal ? (
          <IconButton
            ghost
            icon={revealed ? EyeOff : Eye}
            accessibilityLabel={revealed ? `Hide ${label}` : `Reveal ${label}`}
            onPress={() => (revealed ? hide() : reveal('toggle'))}
          />
        ) : null}
        <CopyButton confirmed={confirmed} onPress={trigger} accessibilityLabel={`Copy ${label}`} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, paddingVertical: 10, gap: 8, minHeight: 64 },
  confirmed: { backgroundColor: color.brassTint },
  pressed: { backgroundColor: color.raised },
  texts: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', alignItems: 'center' },
});
