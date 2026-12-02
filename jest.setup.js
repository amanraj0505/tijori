/* global jest */
// TurboModules only exist in the native binary: give JS tests inert stand-ins.
const inert = extra =>
  new Proxy(extra, { get: (t, p) => (p in t ? t[p] : () => Promise.resolve(null)) });
jest.mock('./src/native/NativeVaultKeystore', () => ({
  __esModule: true,
  default: inert({ getBiometricStatus: () => Promise.resolve('no_hardware') }),
}));
jest.mock('./src/native/NativeSecureClipboard', () => ({ __esModule: true, default: inert({}) }));
jest.mock('./src/native/NativeScreenSecurity', () => ({
  __esModule: true,
  default: inert({
    getElapsedRealtime: () => Promise.resolve(Date.now()),
    getLastBackgroundAt: () => Promise.resolve(-1),
    getLastScreenOffAt: () => Promise.resolve(-1),
    addListener: () => {},
    removeListeners: () => {},
  }),
}));
jest.mock('./src/native/NativeCardScanner', () => ({
  __esModule: true,
  default: inert({ getStatus: () => Promise.resolve('no_camera') }),
}));
jest.mock('./src/native/NativeSafDocuments', () => ({ __esModule: true, default: inert({}) }));
jest.mock('./src/native/NativeDeviceIntegrity', () => ({
  __esModule: true,
  default: inert({
    getBootCount: () => Promise.resolve(1),
    isCompromised: () => Promise.resolve({ rooted: false, debuggerAttached: false, emulator: false }),
  }),
}));
jest.mock('./src/native/NativeVaultFiles', () => ({
  __esModule: true,
  default: inert({ readHeader: () => Promise.resolve(null), getAppVersion: () => Promise.resolve('1.0.0') }),
}));
jest.mock('react-native-quick-crypto', () => ({}));
jest.mock('@op-engineering/op-sqlite', () => ({ open: () => { throw new Error('op-sqlite not available in Jest'); } }));
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-haptic-feedback', () => ({ __esModule: true, default: { trigger: () => {} } }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
