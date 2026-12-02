import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ItemType } from '@/core/model';

/** Params never carry secrets (spec §17) — only ids, types and modes. */
export type RootStackParamList = {
  // onboarding
  Welcome: undefined;
  CreatePassword: { restore?: boolean } | undefined;
  RecoveryKey: { mode: 'onboarding' | 'settings' };
  RecoveryConfirm: { mode: 'onboarding' | 'settings' };
  EnableFingerprint: { restore?: boolean } | undefined;
  RestoreStart: undefined;
  SetPin: { mode: 'onboarding' | 'settings' };
  // lock
  Lock: undefined;
  PasswordUnlock: { mode: 'password' | 'recovery' } | undefined;
  // app
  Home: undefined;
  ItemDetail: { id: string };
  ItemEdit: { id?: string; type?: ItemType };
  Generator: undefined;
  Settings: undefined;
  SecuritySettings: undefined;
  ChangePassword: { forced?: boolean } | undefined;
  Backup: undefined;
  ExportFlow: { csv?: boolean } | undefined;
  RestoreFlow: undefined;
  KeepImportWizard: undefined;
  Trash: undefined;
  About: undefined;
  DevGallery: undefined;
  DevSelfTest: undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

declare global {
   
  namespace ReactNavigation {
     
    interface RootParamList extends RootStackParamList {}
  }
}
