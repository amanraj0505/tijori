import { useState } from 'react';
import { s } from '@/app/strings';
import type { BackupEnvelope, BackupPayload } from '@/core/formats/tijoriBackup';
import { openBackup, pickBackupFile } from '@/services/backup';
import { haptic } from '@/ui/haptics';

/** Pick a .tijori file, then open it with its password. Shared by Welcome-restore and Backup-restore. */
export function useRestorePicker() {
  const [file, setFile] = useState<{ name: string; envelope: BackupEnvelope } | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    try {
      setFile(await pickBackupFile());
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'CANCELLED') {
        setError(code === 'BACKUP_INVALID' ? s.backup.notBackup : s.backup.damaged);
      }
    }
  }

  async function open(): Promise<BackupPayload | null> {
    if (!file || !password) {
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = await openBackup(file.envelope, password);
      setPassword('');
      return payload;
    } catch (e) {
      const code = (e as { code?: string }).code;
      haptic.error();
      setError(code === 'AUTH_FAILED' ? s.backup.wrongPassword : s.backup.damaged);
      return null;
    } finally {
      setBusy(false);
    }
  }

  return { file, password, setPassword, busy, error, pick, open, reset: () => setFile(null) };
}
