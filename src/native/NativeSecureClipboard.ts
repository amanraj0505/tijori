import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  copy(text: string, clearAfterSeconds: number, sensitive: boolean): Promise<void>;
  clearNow(): Promise<void>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('SecureClipboard');
