import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import Animated, { cubicBezier } from 'react-native-reanimated';

import { PressScale } from '@/components/press';
import { Text } from '@/components/text';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { colors, fontFamily, fontSize, radius, spacing, type } from '@/theme';

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
}

/**
 * Filled shapes, no outlines. One solid primary per screen; everything else is
 * a quiet tinted fill, so the eye lands on the action that matters. Danger is
 * a red tint rather than a red slab: it should read as "careful", not shout
 * from every listing card.
 */
const BUTTON_COLORS: Record<ButtonVariant, { bg: string; fg: string }> = {
  primary: { bg: colors.softBlack, fg: colors.white },
  secondary: { bg: colors.lightGray, fg: colors.softBlack },
  ghost: { bg: 'transparent', fg: colors.charcoal },
  danger: { bg: colors.dangerTint, fg: colors.danger },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  icon,
}: ButtonProps) {
  const t = useT();
  const palette = BUTTON_COLORS[variant];
  const inactive = disabled || loading;

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={[
        styles.button,
        { backgroundColor: palette.bg, opacity: inactive ? 0.45 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon}
          <Text style={[styles.buttonLabel, { color: palette.fg }]}>{t(label)}</Text>
        </View>
      )}
    </PressScale>
  );
}

/* -------------------------------------------------------------------------- */
/* Chip — filter pills and tags                                               */
/* -------------------------------------------------------------------------- */

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const t = useT();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
        {t(label)}
      </Text>
    </PressScale>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented — one of two or three views of the same list                     */
/* -------------------------------------------------------------------------- */

/**
 * A tinted track with the chosen segment raised in white. Used where a screen
 * shows one of a few lists (renting or hosting, inbox or archived): chips
 * read as filters that combine, and these do not.
 */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const t = useT();
  const [width, setWidth] = useState(0);
  const segWidth = width / options.length;
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  return (
    <View
      style={styles.segTrack}
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 6)}
    >
      {/* One raised pill that slides to the choice, rather than one per segment. */}
      {width > 0 && (
        <Animated.View
          style={[
            styles.segOn,
            styles.segPill,
            {
              width: segWidth,
              transform: [{ translateX: index * segWidth }],
              transitionProperty: 'transform',
              transitionDuration: 220,
              transitionTimingFunction: EASE_OUT,
            },
          ]}
        />
      )}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) haptic('select');
              onChange(o.key);
            }}
            // Until the track is measured there is no pill, so the segment
            // raises itself for that first frame.
            style={[styles.seg, on && width === 0 && styles.segOn]}
          >
            <Text style={[styles.segLabel, on && styles.segLabelOn]} numberOfLines={1}>
              {t(o.label)}
              {o.count !== undefined ? ` ${o.count}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* TextField                                                                  */
/* -------------------------------------------------------------------------- */

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
  /**
   * Control shown on the label row, right-aligned — e.g. an
   * action beside Description. It sits with the label rather than above the
   * field so it reads as being about that field, and so it cannot be mistaken
   * for part of the value being edited.
   */
  accessory?: ReactNode;
}

export function TextField({
  label,
  error,
  hint,
  style,
  accessory,
  placeholder,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const t = useT();
  // A filled field with no outline at rest, and a dark outline only while it
  // has focus: the one field being typed in is the one that stands out.
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.fieldLabel}>{t(label)}</Text>
        {accessory}
      </View>
      <AnimatedTextInput
        placeholderTextColor={colors.muted}
        placeholder={placeholder ? t(placeholder) : undefined}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          focused && styles.inputFocused,
          !!error && styles.inputError,
          style,
          {
            transitionProperty: ['borderColor', 'backgroundColor'],
            transitionDuration: 150,
          },
        ]}
        {...rest}
      />
      {!!error && <Text style={styles.fieldError}>{error}</Text>}
      {!error && !!hint && <Text style={styles.fieldHint}>{t(hint)}</Text>}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Section heading                                                            */
/* -------------------------------------------------------------------------- */

export function SectionTitle({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <Text style={styles.sectionTitle}>
      {typeof children === 'string' ? t(children) : children}
    </Text>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54,
    // Pill: you can press it. Rounded block: a choice or a field.
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  buttonLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize.md,
    letterSpacing: -0.1,
  },

  chip: {
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.lightGray,
  },
  chipSelected: { backgroundColor: colors.softBlack },
  chipLabel: { ...type.label, color: colors.charcoal },
  chipLabelSelected: { color: colors.white },

  segTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.md,
    backgroundColor: colors.lightGray,
  },
  seg: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md - 3,
  },
  segOn: {
    backgroundColor: colors.white,
    shadowColor: '#0E1116',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  // No elevation: on Android it would lift the pill over the labels.
  segPill: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: radius.md - 3,
    elevation: 0,
  },
  segLabel: { ...type.label, color: colors.muted },
  segLabelOn: { color: colors.softBlack },

  fieldWrap: { gap: spacing.sm },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fieldLabel: { ...type.label, color: colors.softBlack },
  input: {
    minHeight: 54,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.md,
    color: colors.softBlack,
    backgroundColor: colors.lightGray,
  },
  inputFocused: { borderColor: colors.softBlack, backgroundColor: colors.white },
  inputError: { borderColor: colors.danger },
  fieldError: {
    ...type.caption,
    color: colors.danger,
  },
  fieldHint: type.caption,

  sectionTitle: {
    ...type.h2,
    marginBottom: spacing.xs,
  },
});
