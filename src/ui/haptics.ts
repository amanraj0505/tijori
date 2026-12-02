import HapticFeedback from 'react-native-haptic-feedback';

const opts = { enableVibrateFallback: false, ignoreAndroidSystemSettings: false };

export const haptic = {
  light: () => HapticFeedback.trigger('impactLight', opts),
  error: () => HapticFeedback.trigger('notificationError', opts),
};
