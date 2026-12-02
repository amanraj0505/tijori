import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, View } from 'react-native';
import { Eye, ImagePlus, ScanLine, X } from 'lucide-react-native';
import { color, icon, radius } from '../tokens';
import { IconButton } from './IconButton';
import { Text } from './Text';

const CARD_RATIO = 85.6 / 53.98;
const REVEAL_MS = 30_000;

const PHOTO_RATIO = 4 / 3;

const jpeg = (b64: string) => ({ uri: `data:image/jpeg;base64,${b64}` });

/** Width / height of a base64 JPEG once it is known; clamped so a tile never gets absurd. */
function useAspect(b64: string | null, fallback: number): number {
  const [aspect, setAspect] = useState(fallback);
  useEffect(() => {
    if (!b64) {
      setAspect(fallback);
      return;
    }
    let live = true;
    Image.getSize(
      jpeg(b64).uri,
      (w, h) => {
        if (live && w > 0 && h > 0) {
          setAspect(Math.min(2, Math.max(0.6, w / h)));
        }
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [b64, fallback]);
  return aspect;
}

interface SlotProps {
  label: string;
  emptyLabel: string;
  /** Base64 JPEG, or '' when empty. */
  value: string;
  busy?: boolean;
  disabled?: boolean;
  onScan: () => void;
  onRemove: () => void;
  removeLabel: string;
  rescanLabel: string;
  testID?: string;
}

/** Edit form: a card-shaped slot that scans one side, or shows the photo with a remove button. */
export function CardPhotoSlot({ label, emptyLabel, value, busy, disabled, onScan, onRemove, removeLabel, rescanLabel, testID }: SlotProps) {
  return (
    <View style={styles.slotWrap}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={value ? rescanLabel : emptyLabel}
        disabled={disabled || busy}
        onPress={onScan}
        style={({ pressed }) => [styles.tile, !value && styles.empty, pressed && styles.pressed]}
      >
        {value ? (
          <Image source={jpeg(value)} style={styles.image} resizeMode="cover" />
        ) : busy ? (
          <ActivityIndicator color={color.brass} />
        ) : (
          <View style={styles.emptyInner}>
            <ScanLine size={icon.button} color={color.brass} strokeWidth={icon.stroke} />
            <Text variant="label" color={color.textSoft}>
              {emptyLabel}
            </Text>
          </View>
        )}
      </Pressable>
      <View style={styles.slotFooter}>
        <Text variant="labelSmall">{label}</Text>
        {value ? <IconButton ghost icon={X} accessibilityLabel={removeLabel} onPress={onRemove} /> : null}
      </View>
    </View>
  );
}

interface PhotoSlotProps {
  label: string;
  /** Base64 JPEG, or '' while the first photo is being taken. */
  value: string;
  busy?: boolean;
  disabled?: boolean;
  /** Replace the photo (camera or gallery). */
  onReplace: () => void;
  onRemove: () => void;
  replaceLabel: string;
  removeLabel: string;
  testID?: string;
}

/** Edit form: a photo kept in a custom field. Tap to replace it; X removes the field. */
export function PhotoFieldSlot({ label, value, busy, disabled, onReplace, onRemove, replaceLabel, removeLabel, testID }: PhotoSlotProps) {
  const aspect = useAspect(value || null, PHOTO_RATIO);
  return (
    <View style={styles.photoField}>
      <View style={styles.slotFooter}>
        <Text variant="label">{label}</Text>
        <IconButton ghost icon={X} accessibilityLabel={removeLabel} onPress={onRemove} />
      </View>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={replaceLabel}
        disabled={disabled || busy}
        onPress={onReplace}
        style={({ pressed }) => [styles.tile, { aspectRatio: aspect }, !value && styles.empty, pressed && styles.pressed]}
      >
        {busy ? (
          <ActivityIndicator color={color.brass} />
        ) : value ? (
          <Image source={jpeg(value)} style={styles.image} resizeMode="contain" />
        ) : (
          <View style={styles.emptyInner}>
            <ImagePlus size={icon.button} color={color.brass} strokeWidth={icon.stroke} />
            <Text variant="label" color={color.textSoft}>
              {replaceLabel}
            </Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

interface ViewProps {
  label: string;
  hiddenLabel: string;
  /** Decrypts on demand. */
  onReveal: () => Promise<string>;
  /** 'card' (ID-1 shape, the default) or 'photo' (shape follows the picture once shown). */
  shape?: 'card' | 'photo';
}

/**
 * Detail screen: hidden until tapped, then shown for 30 s, until tapped again, or until the app
 * leaves the foreground. The decrypted photo lives only in this component's state.
 */
export function CardPhotoView({ label, hiddenLabel, onReveal, shape = 'card' }: ViewProps) {
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = shape === 'card' ? CARD_RATIO : PHOTO_RATIO;
  const photoAspect = useAspect(shape === 'photo' ? shown : null, base);
  const aspect = shape === 'photo' ? photoAspect : CARD_RATIO;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    setShown(null);
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', st => {
      if (st !== 'active') {
        hide();
      }
    });
    return () => {
      sub.remove();
      hide();
    };
  }, [hide]);

  async function toggle() {
    if (shown) {
      hide();
      return;
    }
    setBusy(true);
    try {
      setShown(await onReveal());
      timer.current = setTimeout(hide, REVEAL_MS);
    } catch {
      hide();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.viewWrap}>
      <Text variant="labelSmall">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        onPress={toggle}
        style={({ pressed }) => [styles.tile, { aspectRatio: aspect }, pressed && styles.pressed]}
      >
        {shown ? (
          <Image source={jpeg(shown)} style={styles.image} resizeMode="contain" />
        ) : busy ? (
          <ActivityIndicator color={color.brass} />
        ) : (
          <View style={styles.emptyInner}>
            <Eye size={icon.button} color={color.muted} strokeWidth={icon.stroke} />
            <Text variant="label">{hiddenLabel}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  slotWrap: { flex: 1, gap: 2 },
  slotFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingLeft: 4 },
  viewWrap: { gap: 8 },
  photoField: { gap: 4 },
  tile: {
    aspectRatio: CARD_RATIO,
    borderRadius: radius.tile,
    backgroundColor: color.raised,
    borderWidth: 1,
    borderColor: color.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { borderStyle: 'dashed', borderColor: color.brass, backgroundColor: color.brassTint },
  emptyInner: { alignItems: 'center', gap: 6 },
  pressed: { opacity: 0.8 },
  image: { width: '100%', height: '100%' },
});
