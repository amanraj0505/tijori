import React, { useEffect, useState } from 'react';
import { AlarmClock, Clipboard, Fingerprint, Grid3x3, KeyRound, RotateCcw, ShieldCheck } from 'lucide-react-native';
import { s } from '@/app/strings';
import type { ScreenProps } from '@/app/navTypes';
import { useSession } from '@/app/stores';
import { withoutAutoLock } from '@/services/autoLock';
import * as session from '@/services/session';
import { holdRecoveryKey } from '@/services/transient';
import { Card, Divider, ListRow, Screen, Switch, Text } from '@/ui/components';
import { useToast } from '@/ui/toastStore';
import { BackHeader, Section } from './Header';
import { OptionSheet } from './OptionSheet';
import { PasswordConfirmSheet } from './PasswordConfirmSheet';

const AUTO_LOCK = [0, 15, 30, 60, 300];
const CLIPBOARD = [15, 30, 60, 120];
const REAUTH = [1, 3, 7, 14];

const lockLabel = (n: number) => (n === 0 ? s.settings.immediately : s.settings.seconds(n));

export function SecuritySettingsScreen({ navigation }: ScreenProps<'SecuritySettings'>) {
  const { prefs, biometricEnabled, pinEnabled } = useSession();
  const [sheet, setSheet] = useState<'auto' | 'clip' | 'reauth' | null>(null);
  const [confirm, setConfirm] = useState<'recovery' | 'bioOn' | 'pinOn' | null>(null);
  const [bioStatus, setBioStatus] = useState('unavailable');
  const showMessage = useToast(st => st.showMessage);
  useEffect(() => {
    session.biometricStatus().then(setBioStatus);
  }, []);
  if (!prefs) {
    return null;
  }

  async function toggleBio(on: boolean) {
    if (on) {
      setConfirm('bioOn');
    } else {
      await session.disableBiometric();
    }
  }

  return (
    <Screen scroll>
      <BackHeader title={s.settings.security} />
      <Section title="Locking" />
      <Card>
        <ListRow testID="auto-lock" icon={AlarmClock} title={s.settings.autoLock} subtitle={lockLabel(prefs.autoLockSeconds)} onPress={() => setSheet('auto')} />
        <Divider />
        <ListRow icon={Clipboard} title={s.settings.clipboard} subtitle={s.settings.seconds(prefs.clipboardClearSeconds)} onPress={() => setSheet('clip')} />
        <Divider />
        <ListRow icon={RotateCcw} title={s.settings.reauth} subtitle={`${prefs.passwordReauthDays} days`} onPress={() => setSheet('reauth')} />
      </Card>
      <Section title="Unlock" />
      <Card>
        <ListRow
          icon={Fingerprint}
          title={s.settings.fingerprint}
          subtitle={bioStatus === 'available' ? undefined : s.settings.fingerprintNone}
          chevron={false}
          trailing={
            <Switch
              value={biometricEnabled}
              disabled={bioStatus !== 'available' && !biometricEnabled}
              onValueChange={toggleBio}
              accessibilityLabel={s.settings.fingerprint}
            />
          }
        />
        <Divider />
        <ListRow
          icon={Grid3x3}
          title={s.pin.setting}
          subtitle={s.pin.settingBody}
          chevron={false}
          trailing={
            <Switch
              value={pinEnabled}
              onValueChange={v => (v ? setConfirm('pinOn') : session.disablePin())}
              accessibilityLabel={s.pin.setting}
            />
          }
        />
        <Divider />
        <ListRow testID="change-password" icon={KeyRound} title={s.settings.changePassword} onPress={() => navigation.navigate('ChangePassword')} />
        <Divider />
        <ListRow icon={ShieldCheck} title={s.settings.showRecovery} subtitle={s.settings.showRecoveryBody} onPress={() => setConfirm('recovery')} />
      </Card>
      <Text variant="label" style={{ marginTop: 16 }}>
        Fingerprint and PIN unlock still ask for your master password every {prefs.passwordReauthDays} days, after a restart, and when fingerprints on this phone change.
      </Text>

      <OptionSheet
        visible={sheet === 'auto'}
        title={s.settings.autoLock}
        options={AUTO_LOCK.map(v => ({ value: v, label: lockLabel(v) }))}
        value={prefs.autoLockSeconds}
        onClose={() => setSheet(null)}
        onPick={async v => {
          setSheet(null);
          await session.updatePrefs({ autoLockSeconds: v });
        }}
      />
      <OptionSheet
        visible={sheet === 'clip'}
        title={s.settings.clipboard}
        options={CLIPBOARD.map(v => ({ value: v, label: s.settings.seconds(v) }))}
        value={prefs.clipboardClearSeconds}
        onClose={() => setSheet(null)}
        onPick={async v => {
          setSheet(null);
          await session.updatePrefs({ clipboardClearSeconds: v });
        }}
      />
      <OptionSheet
        visible={sheet === 'reauth'}
        title={s.settings.reauth}
        options={REAUTH.map(v => ({ value: v, label: `${v} days` }))}
        value={prefs.passwordReauthDays}
        onClose={() => setSheet(null)}
        onPick={async v => {
          setSheet(null);
          await session.updatePrefs({ passwordReauthDays: v });
        }}
      />
      <PasswordConfirmSheet
        visible={confirm !== null}
        body={confirm === 'recovery' ? s.settings.showRecoveryBody : undefined}
        onClose={() => setConfirm(null)}
        onConfirmed={async () => {
          const what = confirm;
          setConfirm(null);
          if (what === 'recovery') {
            const rk = await session.regenerateRecoveryKey();
            holdRecoveryKey(rk.groups);
            rk.bytes.fill(0);
            navigation.navigate('RecoveryKey', { mode: 'settings' });
          } else if (what === 'pinOn') {
            navigation.navigate('SetPin', { mode: 'settings' });
          } else if (what === 'bioOn') {
            try {
              await withoutAutoLock(() => session.enableBiometric());
              showMessage('Fingerprint unlock is on');
            } catch (e) {
              if ((e as { code?: string }).code !== 'CANCELLED') {
                showMessage("Couldn't turn on fingerprint unlock");
              }
            }
          }
        }}
      />
    </Screen>
  );
}
