import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { colors } from '@/theme';

/** Save or unsave. Saving pops and is felt; unsaving is quiet. */
export function HeartButton({
  saved,
  onToggle,
  small,
}: {
  saved: boolean;
  onToggle: () => void;
  small?: boolean;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? 'Remove from saved' : 'Save this rental'}
      accessibilityState={{ selected: saved }}
      // The circle is small on the grid; the touch target is not.
      hitSlop={small ? 8 : 4}
      onPress={() => {
        if (!saved) {
          haptic('success');
          if (!reduced)
            scale.set(
              withSequence(
                withTiming(0.8, { duration: 80 }),
                withSpring(1, { duration: 400, dampingRatio: 0.5 }),
              ),
            );
        }
        onToggle();
      }}
    >
      <Animated.View style={[styles.circle, small && styles.small, style]}>
        <Ionicons
          name={saved ? 'heart' : 'heart-outline'}
          size={small ? 18 : 22}
          color={colors.softBlack}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  small: { width: 34, height: 34, borderRadius: 17 },
});
