import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Camera, ChevronLeft, Copy, History, ImagePlus, Images, Plus, Trash2, Wand2, X } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useVaultList } from '@/app/stores';
import type { FieldKind, ItemType, PlainField } from '@/core/model';
import * as vault from '@/services/vault';
import { cardScannerAvailable, pickPhoto, scanCard, takePhoto } from '@/services/device';
import { useToast } from '@/ui/toastStore';
import { BottomSheet, Button, Card, CardPhotoSlot, Chip, Divider, IconButton, Input, ListRow, PhotoFieldSlot, Screen, Text, useCopyConfirm } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { relativeTime } from '@/ui/format';
import { color, font } from '@/ui/tokens';
import { GeneratorPanel } from '../generator/GeneratorPanel';
import { TEMPLATES, detectNetwork, emptyFields, fieldDef, validateField } from './templates';

const fieldSchema = z.object({
  key: z.string(),
  label: z.string().min(1),
  kind: z.enum(['text', 'secret', 'number', 'date', 'multiline', 'url', 'email', 'enum', 'image']),
  sensitive: z.boolean(),
  value: z.string(),
  custom: z.boolean().optional(),
});
const formSchema = z.object({
  title: z.string().trim().min(1, 'Give it a name'),
  favorite: z.boolean(),
  fields: z.array(fieldSchema),
});
type FormValues = z.infer<typeof formSchema>;

const CUSTOM_KINDS: Array<{ value: FieldKind; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'secret', label: 'Secret' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'multiline', label: 'Long text' },
  { value: 'image', label: 'Photo' },
];

/** Where a picked photo goes: an existing photo field (replace) or a new custom field. */
type PhotoTarget = { index: number } | { label: string };

export function ItemEditScreen({ navigation, route }: ScreenProps<'ItemEdit'>) {
  const editingId = route.params.id ?? null;
  const [type, setType] = useState<ItemType>(route.params.type ?? 'login');
  const [loading, setLoading] = useState(!!editingId);
  const [saving, setSaving] = useState(false);
  const [genFor, setGenFor] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const allowLeave = useRef(false);
  const pendingAction = useRef<(() => void) | null>(null);
  const refresh = useVaultList(st => st.refresh);
  const showMessage = useToast(st => st.showMessage);
  const [canScan, setCanScan] = useState(false);
  const [scanning, setScanning] = useState<'front' | 'back' | null>(null);
  const [photoTarget, setPhotoTarget] = useState<PhotoTarget | null>(null);
  const [photoBusy, setPhotoBusy] = useState<number | 'new' | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: '', favorite: false, fields: editingId ? [] : emptyFields(route.params.type ?? 'login') },
  });
  const { control, handleSubmit, reset, watch, setValue, formState } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'fields', keyName: '_rid' });

  useEffect(() => {
    if (!editingId) {
      return;
    }
    let live = true;
    vault
      .decryptForEdit(editingId)
      .then(e => {
        if (!live) {
          return;
        }
        setType(e.type);
        reset({ title: e.title, favorite: e.favorite, fields: e.fields });
        setLoading(false);
      })
      .catch(() => navigation.goBack());
    return () => {
      live = false;
      // Drop decrypted values on unmount.
      reset({ title: '', favorite: false, fields: [] });
    };
  }, [editingId, navigation, reset]);

  // Discard confirm on back when dirty (hardware back included).
  useEffect(
    () =>
      navigation.addListener('beforeRemove', e => {
        if (allowLeave.current || !formState.isDirty) {
          return;
        }
        e.preventDefault();
        pendingAction.current = () => navigation.dispatch(e.data.action);
        setDiscardOpen(true);
      }),
    [navigation, formState.isDirty],
  );

  useEffect(() => {
    cardScannerAvailable().then(setCanScan);
  }, []);

  async function onScan(side: 'front' | 'back') {
    setScanning(side);
    try {
      const card = await scanCard(side);
      const current = form.getValues('fields');
      const set = (key: string, v: string, onlyIfEmpty = false) => {
        const i = current.findIndex(f => f.key === key && !f.custom);
        if (i >= 0 && v && (!onlyIfEmpty || !current[i]!.value)) {
          setValue(`fields.${i}.value`, v, { shouldDirty: true });
        }
      };
      set(side === 'front' ? 'frontImage' : 'backImage', card.image);
      // The front is the authority for what it shows; the back only fills gaps (some cards
      // print the number on the back).
      set('cardNumber', card.number, side === 'back');
      set('expiry', card.expiry, side === 'back');
      set('nameOnCard', card.name, true);
      if (card.number && !form.getValues('title').trim()) {
        const net = detectNetwork(card.number);
        setValue('title', `${net || 'Card'} •••• ${card.number.slice(-4)}`, { shouldDirty: true });
      }
      haptic.light();
      showMessage(side === 'back' ? s.scan.backDone : s.scan.done);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'PERMISSION_DENIED') {
        showMessage(s.scan.denied);
      } else if (code !== 'CANCELLED') {
        showMessage(s.scan.failed);
      }
    } finally {
      setScanning(null);
    }
  }

  /** Label for a new photo field: "Photo", then "Photo 2", "Photo 3"… */
  function nextPhotoLabel(base: string = s.photo.defaultLabel): string {
    const taken = new Set(form.getValues('fields').map(f => f.label));
    if (!taken.has(base)) {
      return base;
    }
    let n = 2;
    while (taken.has(`${base} ${n}`)) {
      n++;
    }
    return `${base} ${n}`;
  }

  async function addPhoto(source: 'camera' | 'gallery') {
    const target = photoTarget;
    setPhotoTarget(null);
    if (!target) {
      return;
    }
    setPhotoBusy('index' in target ? target.index : 'new');
    try {
      const image = source === 'camera' ? await takePhoto() : await pickPhoto();
      if ('index' in target) {
        setValue(`fields.${target.index}.value`, image, { shouldDirty: true });
      } else {
        append({ key: `c_${Date.now().toString(36)}`, label: target.label, kind: 'image', sensitive: true, value: image, custom: true });
      }
      haptic.light();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'PERMISSION_DENIED') {
        showMessage(s.photo.denied);
      } else if (code !== 'CANCELLED') {
        showMessage(s.photo.failed);
      }
    } finally {
      setPhotoBusy(null);
    }
  }

  function clearPhoto(key: string) {
    const i = form.getValues('fields').findIndex(f => f.key === key && !f.custom);
    if (i >= 0) {
      setValue(`fields.${i}.value`, '', { shouldDirty: true });
    }
  }

  const values = watch('fields');
  const plain: Record<string, string> = {};
  values.forEach(f => {
    if (!f.custom) {
      plain[f.key] = f.value;
    }
  });

  const onSave = handleSubmit(async v => {
    setSaving(true);
    try {
      const id = await vault.saveItem({ id: editingId, type, title: v.title, favorite: v.favorite, fields: v.fields as PlainField[] });
      haptic.light();
      allowLeave.current = true;
      reset({ title: '', favorite: false, fields: [] });
      await refresh();
      if (editingId) {
        navigation.goBack();
      } else {
        navigation.replace('ItemDetail', { id });
      }
    } catch {
      setSaving(false);
    }
  });

  const leaveWith = useCallback(
    (fn: () => void) => {
      allowLeave.current = true;
      fn();
    },
    [],
  );

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={color.brass} style={{ marginTop: 80 }} />
      </Screen>
    );
  }

  const template = TEMPLATES[type];
  const photoSlots = values.filter(f => f.kind === 'image' && !f.custom);

  return (
    <Screen
      scroll
      footer={<Button testID="save-item" title={s.edit.save} onPress={onSave} loading={saving} />}
    >
      <View style={styles.header}>
        <IconButton icon={ChevronLeft} accessibilityLabel={s.common.back} onPress={() => navigation.goBack()} />
        <Text variant="heading" style={styles.headerTitle} numberOfLines={1}>
          {editingId ? s.edit.editTitle : s.edit.newTitle(template.label)}
        </Text>
      </View>

      <View style={styles.form}>
        {photoSlots.length > 0 && (canScan || photoSlots.some(p => p.value)) ? (
          <View style={styles.photos}>
            <View style={styles.photoRow}>
              {photoSlots.map(p => {
                const side = p.key === 'backImage' ? 'back' : 'front';
                const name = side === 'back' ? s.scan.back : s.scan.front;
                return (
                  <CardPhotoSlot
                    key={p.key}
                    testID={`photo-${side}`}
                    label={name}
                    emptyLabel={side === 'back' ? s.scan.scanBack : s.scan.scanFront}
                    value={p.value}
                    busy={scanning === side}
                    disabled={!canScan || scanning !== null}
                    onScan={() => onScan(side)}
                    onRemove={() => clearPhoto(p.key)}
                    removeLabel={s.scan.remove(name)}
                    rescanLabel={s.scan.rescan(name)}
                  />
                );
              })}
            </View>
            {canScan ? <Text variant="label">{s.scan.hint}</Text> : null}
          </View>
        ) : null}
        <Controller
          control={control}
          name="title"
          render={({ field, fieldState }) => (
            <Input
              testID="field-title"
              label={s.edit.name}
              placeholder={s.edit.namePlaceholder}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
              autoCapitalize="words"
              autoFocus={!editingId}
            />
          )}
        />

        {fields.map((f, index) => {
          if (f.kind === 'image') {
            if (!f.custom) {
              return null; // card photos: shown as slots above
            }
            return (
              <PhotoFieldSlot
                key={f._rid}
                testID={`photo-field-${index}`}
                label={f.label}
                value={values[index]?.value ?? ''}
                busy={photoBusy === index}
                disabled={photoBusy !== null}
                onReplace={() => setPhotoTarget({ index })}
                onRemove={() => remove(index)}
                replaceLabel={s.photo.replace(f.label)}
                removeLabel={s.photo.remove(f.label)}
              />
            );
          }
          const def = f.custom ? undefined : fieldDef(type, f.key);
          return (
            <Controller
              key={f._rid}
              control={control}
              name={`fields.${index}.value`}
              render={({ field }) => {
                if (f.kind === 'enum' && def?.options) {
                  return (
                    <View style={styles.enumWrap}>
                      <Text variant="label">{f.label}</Text>
                      <View style={styles.enumRow}>
                        {def.options.map(o => (
                          <Chip key={o} label={o} active={field.value === o} onPress={() => field.onChange(field.value === o ? '' : o)} />
                        ))}
                      </View>
                    </View>
                  );
                }
                const warning = f.custom ? null : validateField(type, f.key, field.value, plain);
                return (
                  <Input
                    testID={`field-${f.key}`}
                    label={f.label}
                    placeholder={def?.placeholder}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    secret={f.sensitive && f.kind !== 'multiline'}
                    mono={f.kind === 'number' || f.sensitive}
                    multiline={f.kind === 'multiline'}
                    style={def?.tall ? styles.tall : undefined}
                    keyboardType={def?.keyboard ?? (f.kind === 'number' ? 'number-pad' : 'default')}
                    autoCapitalize={
                      def?.normalize === 'upperNoSpace'
                        ? 'characters'
                        : f.kind === 'text' && !def?.keyboard
                          ? 'sentences'
                          : 'none'
                    }
                    warning={field.value ? warning : null}
                    trailing={
                      <>
                        {def?.generator ? (
                          <IconButton ghost icon={Wand2} accessibilityLabel={`${s.edit.generate} ${f.label.toLowerCase()}`} onPress={() => setGenFor(index)} />
                        ) : null}
                        {f.custom ? <IconButton ghost icon={X} accessibilityLabel={s.edit.removeField(f.label)} onPress={() => remove(index)} /> : null}
                      </>
                    }
                  />
                );
              }}
            />
          );
        })}

        {photoBusy === 'new' ? <ActivityIndicator color={color.brass} style={styles.photoBusy} /> : null}
        {type === 'custom' ? (
          <View style={styles.addRow}>
            <Button variant="secondary" icon={Plus} title={s.edit.addField} onPress={() => setAddOpen(true)} style={styles.flex} />
            <Button
              testID="add-photo"
              variant="secondary"
              icon={ImagePlus}
              title={s.photo.add}
              disabled={photoBusy !== null}
              onPress={() => setPhotoTarget({ label: nextPhotoLabel() })}
              style={styles.flex}
            />
          </View>
        ) : (
          <Button variant="secondary" icon={Plus} title={s.edit.addField} onPress={() => setAddOpen(true)} />
        )}

        {editingId ? (
          <Card style={styles.overflow}>
            {template.history ? (
              <>
                <ListRow icon={History} title={s.edit.history} onPress={() => setHistoryOpen(true)} />
                <Divider />
              </>
            ) : null}
            <ListRow
              icon={Copy}
              title={s.edit.duplicate}
              onPress={async () => {
                const id = await vault.duplicateItem(editingId);
                await refresh();
                leaveWith(() => navigation.replace('ItemEdit', { id }));
              }}
            />
            <Divider />
            <ListRow icon={Trash2} title={s.edit.trash} danger chevron={false} onPress={() => setTrashOpen(true)} />
          </Card>
        ) : null}
      </View>

      <BottomSheet visible={genFor !== null} onClose={() => setGenFor(null)} accessibilityLabel={s.generator.title}>
        <Text variant="heading" style={styles.sheetTitle}>
          {s.generator.title}
        </Text>
        <GeneratorPanel
          onUse={v => {
            if (genFor !== null) {
              setValue(`fields.${genFor}.value`, v, { shouldDirty: true });
            }
            setGenFor(null);
          }}
        />
      </BottomSheet>

      <AddFieldSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={(label, kind) => {
          setAddOpen(false);
          if (kind === 'image') {
            // The field is added once a photo is actually taken or picked.
            setPhotoTarget({ label: nextPhotoLabel(label || s.photo.defaultLabel) });
            return;
          }
          append({ key: `c_${Date.now().toString(36)}`, label, kind, sensitive: kind === 'secret', value: '', custom: true });
        }}
      />

      <PhotoSourceSheet
        visible={photoTarget !== null}
        replacing={photoTarget !== null && 'index' in photoTarget}
        camera={canScan}
        onClose={() => setPhotoTarget(null)}
        onPick={addPhoto}
      />

      <BottomSheet visible={discardOpen} onClose={() => setDiscardOpen(false)}>
        <Text variant="heading">{s.edit.discardTitle}</Text>
        <Text variant="body" style={styles.sheetBody}>
          {s.edit.discardBody}
        </Text>
        <View style={styles.sheetButtons}>
          <Button
            variant="danger"
            title={s.edit.discard}
            onPress={() => {
              setDiscardOpen(false);
              reset({ title: '', favorite: false, fields: [] });
              leaveWith(() => pendingAction.current?.());
            }}
          />
          <Button variant="secondary" title={s.edit.keepEditing} onPress={() => setDiscardOpen(false)} />
        </View>
      </BottomSheet>

      <BottomSheet visible={trashOpen} onClose={() => setTrashOpen(false)}>
        <Text variant="heading">{s.edit.trash}</Text>
        <Text variant="body" style={styles.sheetBody}>
          {s.edit.trashConfirm}
        </Text>
        <View style={styles.sheetButtons}>
          <Button
            variant="danger"
            title={s.edit.trash}
            onPress={async () => {
              setTrashOpen(false);
              if (editingId) {
                const id = editingId;
                const name = form.getValues('title').trim() || template.label;
                await vault.moveToTrash(id);
                await refresh();
                leaveWith(() => navigation.popToTop());
                showMessage(s.home.movedToTrash(name), {
                  label: s.home.undo,
                  run: async () => {
                    await vault.restoreFromTrash(id);
                    refresh();
                  },
                });
              }
            }}
          />
          <Button variant="secondary" title={s.common.cancel} onPress={() => setTrashOpen(false)} />
        </View>
      </BottomSheet>

      {editingId ? <HistorySheet id={editingId} visible={historyOpen} onClose={() => setHistoryOpen(false)} /> : null}
    </Screen>
  );
}

function AddFieldSheet({ visible, onClose, onAdd }: { visible: boolean; onClose: () => void; onAdd: (label: string, kind: FieldKind) => void }) {
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<FieldKind>('text');
  useEffect(() => {
    if (visible) {
      setLabel('');
      setKind('text');
    }
  }, [visible]);
  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={s.edit.addField}>
      <Text variant="heading" style={styles.sheetTitle}>
        {s.edit.addField}
      </Text>
      <View style={styles.sheetButtons}>
        <Input
          label={kind === 'image' ? s.photo.labelHint : s.edit.fieldName}
          value={label}
          onChangeText={setLabel}
          autoFocus
          autoCapitalize="sentences"
        />
        <Text variant="label">{s.edit.fieldType}</Text>
        <View style={styles.enumRow}>
          {CUSTOM_KINDS.map(k => (
            <Chip key={k.value} label={k.label} active={kind === k.value} onPress={() => setKind(k.value)} />
          ))}
        </View>
        <Button
          title={kind === 'image' ? s.photo.add : s.edit.addField}
          disabled={!label.trim() && kind !== 'image'}
          onPress={() => onAdd(label.trim(), kind)}
        />
      </View>
    </BottomSheet>
  );
}

function PhotoSourceSheet({
  visible,
  replacing,
  camera,
  onClose,
  onPick,
}: {
  visible: boolean;
  replacing: boolean;
  camera: boolean;
  onClose: () => void;
  onPick: (source: 'camera' | 'gallery') => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={s.photo.sheetTitle}>
      <Text variant="heading" style={styles.sheetTitle}>
        {replacing ? s.photo.replaceTitle : s.photo.sheetTitle}
      </Text>
      <Card>
        {camera ? (
          <>
            <ListRow testID="photo-camera" icon={Camera} title={s.photo.camera} subtitle={s.photo.cameraBody} chevron={false} onPress={() => onPick('camera')} />
            <Divider />
          </>
        ) : null}
        <ListRow testID="photo-gallery" icon={Images} title={s.photo.gallery} subtitle={s.photo.galleryBody} chevron={false} onPress={() => onPick('gallery')} />
      </Card>
    </BottomSheet>
  );
}

function HistorySheet({ id, visible, onClose }: { id: string; visible: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<vault.HistoryView[]>([]);
  useEffect(() => {
    if (visible) {
      vault.listFieldHistory(id).then(setRows);
    }
  }, [id, visible]);
  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityLabel={s.edit.history}>
      <Text variant="heading" style={styles.sheetTitle}>
        {s.edit.history}
      </Text>
      {rows.length === 0 ? (
        <Text variant="body">{s.edit.historyEmpty}</Text>
      ) : (
        <Card>
          {rows.map((r, i) => (
            <View key={i}>
              {i > 0 ? <Divider /> : null}
              <HistoryRow id={id} index={i} row={r} />
            </View>
          ))}
        </Card>
      )}
    </BottomSheet>
  );
}

function HistoryRow({ id, index, row }: { id: string; index: number; row: vault.HistoryView }) {
  const { confirmed, trigger } = useCopyConfirm(useCallback(() => vault.copyHistoryValue(id, index), [id, index]));
  return (
    <ListRow
      title={row.label}
      subtitle={`Replaced ${relativeTime(row.changedAt)}`}
      chevron={false}
      onPress={trigger}
      trailing={<Text style={{ fontFamily: font.mono, color: confirmed ? color.brass : color.muted }}>{confirmed ? 'Copied' : '••••••'}</Text>}
    />
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  headerTitle: { flex: 1 },
  form: { gap: 16, paddingTop: 8 },
  photos: { gap: 4 },
  photoRow: { flexDirection: 'row', gap: 12 },
  tall: { minHeight: 220 },
  addRow: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  photoBusy: { paddingVertical: 24 },
  enumWrap: { gap: 8 },
  enumRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  overflow: { marginTop: 8 },
  sheetTitle: { marginBottom: 16 },
  sheetBody: { marginTop: 8, marginBottom: 20 },
  sheetButtons: { gap: 12 },
});

