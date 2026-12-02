import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** `image` is a base64 JPEG of the card, cropped to its edges ('' if no photo was taken). */
export type ScannedCard = { number: string; expiry: string; name: string; image: string };

export interface Spec extends TurboModule {
  /** 'available' | 'no_camera' */
  getStatus(): Promise<string>;
  /**
   * Opens the on-device scanner (CameraX + ML Kit text recognition, no network) for one side of
   * the card ('front' | 'back'). Asks for the camera permission on first use. Finds the card's
   * edges, takes a still when it is steady (or on the shutter), crops it to the card and reads
   * any number / expiry / name. Nothing is written to disk natively; the app encrypts the photo.
   * side 'photo' is a plain camera for custom items: whole frame, shutter only, no text reading
   * (number/expiry/name come back empty; the image is at most 1600 px on the long side).
   * Rejects with CANCELLED, PERMISSION_DENIED, NO_CAMERA or FAILED.
   */
  scan(side: string): Promise<ScannedCard>;
  /**
   * Opens the system photo picker (no storage permission). Resolves with the picked image as a
   * base64 JPEG: upright, at most 1600 px on the long side, metadata stripped. Read in memory only.
   * Rejects with CANCELLED or FAILED.
   */
  pickPhoto(): Promise<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('CardScanner');
