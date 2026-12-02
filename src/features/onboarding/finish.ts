import { useSession, useVaultList } from '@/app/stores';
import { restorePayload } from '@/services/backup';
import { markUnlocked } from '@/services/autoLock';
import { clearRecoveryKey, takeRestore } from '@/services/transient';
import { useToast } from '@/ui/toastStore';
import { s } from '@/app/strings';

/** Last onboarding step: restore pending backup items (if any), then show Home. */
export async function finishOnboarding(): Promise<void> {
  clearRecoveryKey();
  const pending = takeRestore();
  if (pending) {
    const r = await restorePayload(pending, 'fresh');
    useToast.getState().showMessage(s.backup.restored(r.added));
  }
  await markUnlocked();
  useSession.getState().setOnboarding(false);
  await useVaultList.getState().refresh();
}
