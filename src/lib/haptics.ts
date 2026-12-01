import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type Feel = 'select' | 'settle' | 'success';

/**
 * One light touch per thing the user did, fired with the visual change.
 * Android gets its own call: the docs advise against impactAsync there, and
 * this one needs no VIBRATE permission. Never the only feedback, so a phone
 * that cannot do it is ignored.
 */
export function haptic(feel: Feel): void {
  play(feel).catch(() => {});
}

async function play(feel: Feel): Promise<void> {
  if (Platform.OS === 'android') {
    const kind = {
      select: Haptics.AndroidHaptics.Segment_Tick,
      settle: Haptics.AndroidHaptics.Context_Click,
      success: Haptics.AndroidHaptics.Confirm,
    }[feel];
    await Haptics.performAndroidHapticsAsync(kind);
  } else if (Platform.OS === 'ios') {
    if (feel === 'select') await Haptics.selectionAsync();
    else if (feel === 'settle') await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }
}
