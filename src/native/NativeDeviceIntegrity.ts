import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type IntegrityReport = { rooted: boolean; debuggerAttached: boolean; emulator: boolean };

export interface Spec extends TurboModule {
  getBootCount(): Promise<number>;
  isCompromised(): Promise<IntegrityReport>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('DeviceIntegrity');
