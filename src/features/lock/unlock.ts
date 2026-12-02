import { useVaultList } from '@/app/stores';
import { markUnlocked } from '@/services/autoLock';
import { haptic } from '@/ui/haptics';

export async function afterUnlock(): Promise<void> {
  haptic.light();
  await markUnlocked();
  await useVaultList.getState().refresh();
}
