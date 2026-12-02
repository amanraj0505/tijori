import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSession } from './stores';
import type { RootStackParamList } from './navTypes';
import { WelcomeScreen } from '@/features/onboarding/WelcomeScreen';
import { CreatePasswordScreen } from '@/features/onboarding/CreatePasswordScreen';
import { RecoveryKeyScreen, RecoveryConfirmScreen } from '@/features/onboarding/RecoveryKeyScreen';
import { EnableFingerprintScreen } from '@/features/onboarding/EnableFingerprintScreen';
import { RestoreStartScreen } from '@/features/onboarding/RestoreStartScreen';
import { SetPinScreen } from '@/features/lock/SetPinScreen';
import { LockScreen } from '@/features/lock/LockScreen';
import { PasswordUnlockScreen } from '@/features/lock/PasswordUnlockScreen';
import { HomeScreen } from '@/features/vault/HomeScreen';
import { ItemDetailScreen } from '@/features/vault/ItemDetailScreen';
import { ItemEditScreen } from '@/features/vault/ItemEditScreen';
import { GeneratorScreen } from '@/features/generator/GeneratorScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { SecuritySettingsScreen } from '@/features/settings/SecuritySettingsScreen';
import { ChangePasswordScreen } from '@/features/settings/ChangePasswordScreen';
import { TrashScreen } from '@/features/settings/TrashScreen';
import { AboutScreen } from '@/features/settings/AboutScreen';
import { BackupScreen } from '@/features/backup/BackupScreen';
import { ExportFlowScreen } from '@/features/backup/ExportFlowScreen';
import { RestoreFlowScreen } from '@/features/backup/RestoreFlowScreen';
import { KeepImportWizardScreen } from '@/features/backup/KeepImportWizardScreen';
import { DevGalleryScreen } from '@/features/dev/DevGalleryScreen';
import { DevSelfTestScreen } from '@/features/dev/DevSelfTestScreen';
import { color } from '@/ui/tokens';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Picks the stack: no vault → onboarding; vault + locked → lock; unlocked → app.
 * Onboarding stays up while its post-creation steps (recovery key, fingerprint) run.
 */
export function LockGate() {
  const { hasVault, unlocked, onboarding, mustChangePassword } = useSession();
  const showOnboarding = !hasVault || onboarding;
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ink }, animation: 'fade_from_bottom', animationDuration: 220 }}
    >
      {/* navigationKey: switching gate state must reset the stack (some screen names exist in two groups). */}
      {showOnboarding ? (
        <Stack.Group navigationKey="onboarding">
          {!hasVault ? <Stack.Screen name="Welcome" component={WelcomeScreen} /> : null}
          <Stack.Screen name="CreatePassword" component={CreatePasswordScreen} />
          <Stack.Screen name="RestoreStart" component={RestoreStartScreen} />
          <Stack.Screen name="RecoveryKey" component={RecoveryKeyScreen} initialParams={{ mode: 'onboarding' }} />
          <Stack.Screen name="RecoveryConfirm" component={RecoveryConfirmScreen} />
          <Stack.Screen name="EnableFingerprint" component={EnableFingerprintScreen} />
          <Stack.Screen name="SetPin" component={SetPinScreen} />
        </Stack.Group>
      ) : !unlocked ? (
        <Stack.Group navigationKey="locked" screenOptions={{ animation: 'fade' }}>
          <Stack.Screen name="Lock" component={LockScreen} />
          <Stack.Screen name="PasswordUnlock" component={PasswordUnlockScreen} />
        </Stack.Group>
      ) : mustChangePassword ? (
        <Stack.Group navigationKey="mustChange">
          <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} initialParams={{ forced: true }} />
        </Stack.Group>
      ) : (
        <Stack.Group navigationKey="app">
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="ItemDetail" component={ItemDetailScreen} />
          <Stack.Screen name="ItemEdit" component={ItemEditScreen} />
          <Stack.Screen name="Generator" component={GeneratorScreen} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="SecuritySettings" component={SecuritySettingsScreen} />
          <Stack.Screen name="SetPin" component={SetPinScreen} />
          <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
          <Stack.Screen name="RecoveryKey" component={RecoveryKeyScreen} />
          <Stack.Screen name="RecoveryConfirm" component={RecoveryConfirmScreen} />
          <Stack.Screen name="Backup" component={BackupScreen} />
          <Stack.Screen name="ExportFlow" component={ExportFlowScreen} />
          <Stack.Screen name="RestoreFlow" component={RestoreFlowScreen} />
          <Stack.Screen name="KeepImportWizard" component={KeepImportWizardScreen} />
          <Stack.Screen name="Trash" component={TrashScreen} />
          <Stack.Screen name="About" component={AboutScreen} />
          {__DEV__ ? <Stack.Screen name="DevGallery" component={DevGalleryScreen} /> : null}
          {__DEV__ ? <Stack.Screen name="DevSelfTest" component={DevSelfTestScreen} /> : null}
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
}
