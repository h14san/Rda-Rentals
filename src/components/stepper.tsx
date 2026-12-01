import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { PressScale } from '@/components/press';
import { Text } from '@/components/text';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { colors, spacing, type } from '@/theme';

/** A small number, changed with two large buttons. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const t = useT();
  const button = (icon: 'remove' | 'add', next: number, hint: string) => {
    const off = next < min || next > max;
    return (
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`${t(label)}, ${t(hint)}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => {
          haptic('select');
          onChange(next);
        }}
        style={[styles.button, off && styles.off]}
      >
        <Ionicons name={icon} size={22} color={colors.softBlack} />
      </PressScale>
    );
  };
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      {button('remove', value - 1, 'one fewer')}
      <Text style={styles.value} accessibilityLiveRegion="polite">
        {String(value)}
      </Text>
      {button('add', value + 1, 'one more')}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  label: { ...type.body, flex: 1, color: colors.softBlack },
  value: { ...type.bodyStrong, minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
  button: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.gold,
  },
  off: { opacity: 0.3 },
});
