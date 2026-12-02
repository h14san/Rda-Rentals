import { useEffect, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, spacing } from '@/theme';

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);

/** Closes the sheet, then runs `after` once it has gone. */
export type CloseSheet = (after?: () => void) => void;

/**
 * A bottom sheet that follows the finger: drag the top down, flick it, tap
 * outside, or press Android back.
 *
 * `close(after)` waits for the modal to be gone before running `after`. An
 * Alert raised while a modal is still closing is dismissed with it on iOS.
 */
export function Sheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: (close: CloseSheet) => ReactNode;
}) {
  if (!visible) return null;
  return <OpenSheet onClose={onClose}>{children}</OpenSheet>;
}

function OpenSheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: (close: CloseSheet) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  // 0 is open, 1 is gone; the drag is kept apart so it can be in pixels.
  const hidden = useSharedValue(1);
  const drag = useSharedValue(0);
  // Not state: a flick and a scrim tap in the same frame would both
  // read a stale `false` and call onClose (and `after`) twice.
  const closing = useSharedValue(false);

  useEffect(() => {
    hidden.set(withTiming(0, { duration: 300, easing: EASE_SHEET }));
  }, [hidden]);

  const close: CloseSheet = (after) => {
    if (closing.get()) return;
    closing.set(true);
    hidden.set(withTiming(1, { duration: 200, easing: EASE_SHEET }));
    // A timer rather than the animation's callback: an interrupted animation
    // must never leave an invisible sheet over the app.
    setTimeout(() => {
      onClose();
      if (after) setTimeout(after, 80);
    }, 210);
  };
  const dismiss = () => close();

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-24, 24])
    .onUpdate((e) => {
      drag.set(Math.max(0, e.translationY));
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 800) scheduleOnRN(dismiss);
      else drag.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: e.velocityY }));
    });

  const sheetStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - hidden.get() }
      : { transform: [{ translateY: hidden.get() * height + drag.get() }] },
  );
  const scrimStyle = useAnimatedStyle(() => ({ opacity: 1 - hidden.get() }));

  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
          <Pressable style={styles.fill} accessibilityLabel="Close" onPress={dismiss} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }, sheetStyle]}
        >
          {/* Only the top drags, so content inside can still scroll. */}
          <GestureDetector gesture={pan}>
            <View style={styles.grip}>
              <View style={styles.handle} />
            </View>
          </GestureDetector>
          {children(close)}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  fill: { flex: 1 },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
  },
  grip: { height: 32, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.gold },
});
