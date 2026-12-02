import React from 'react';
import { View } from 'react-native';
import { CreditCard, FileText, IdCard, Landmark, LayoutGrid, UserRound, Wifi, Zap, type LucideIcon } from 'lucide-react-native';
import type { ItemType } from '@/core/model';
import { icon as iconTok, tintBg, typeTint } from '../tokens';

export const TYPE_ICON: Record<ItemType, LucideIcon> = {
  login: UserRound,
  bank: Landmark,
  card: CreditCard,
  upi: Zap,
  id: IdCard,
  wifi: Wifi,
  note: FileText,
  custom: LayoutGrid,
};

const SIZES = { list: { box: 40, r: 12, i: 20 }, favorite: { box: 36, r: 11, i: 18 }, detail: { box: 60, r: 18, i: 28 } } as const;

export function ItemIconTile({ type, size = 'list' }: { type: ItemType; size?: keyof typeof SIZES }) {
  const s = SIZES[size];
  const Icon = TYPE_ICON[type];
  const tint = typeTint[type];
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: s.box, height: s.box, borderRadius: s.r, backgroundColor: tintBg(tint), alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon size={s.i} color={tint} strokeWidth={iconTok.stroke} />
    </View>
  );
}
