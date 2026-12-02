import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cubicBezier,
  useReducedMotion,
  type AnimatedProps,
} from 'react-native-reanimated';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A button-like surface that presses in to 97%. The press runs as a Reanimated
 * transition, so a busy JS thread cannot make it stutter. Full-width rows
 * should darken instead: a shrinking row reads as the whole screen moving.
 */
export function PressScale({
  children,
  style,
  ...rest
}: Omit<PressableProps, 'style' | 'children' | 'onPressIn' | 'onPressOut'> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  entering?: AnimatedProps<PressableProps>['entering'];
}) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  return (
    <AnimatedPressable
      pressRetentionOffset={16}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        style,
        {
          transform: [{ scale: pressed && !reduced ? 0.97 : 1 }],
          // Colour and opacity too, so a chip being chosen or a button
          // enabling fades rather than snaps.
          transitionProperty: ['transform', 'backgroundColor', 'opacity'],
          transitionDuration: 120,
          transitionTimingFunction: EASE_OUT,
        },
      ]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
