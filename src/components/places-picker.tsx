import { StyleSheet, View } from 'react-native';

import { PressScale } from '@/components/press';
import { Text } from '@/components/text';
import type { HostPlaces } from '@/features/auth/mode';
import { haptic } from '@/lib/haptics';
import { colors, radius, spacing, type } from '@/theme';

const OPTIONS: { key: HostPlaces; label: string; detail: string; blocks: number[] }[] = [
  { key: 'one', label: 'One place', detail: 'A house, an apartment or a room.', blocks: [30] },
  {
    key: 'many',
    label: 'Several places',
    detail: 'Units in one building, or homes in different areas. You can group them.',
    blocks: [28, 40, 34],
  },
];

/** One place or several: asked at setup, and changeable from the hosting menu. */
export function PlacesPicker({
  value,
  onChange,
}: {
  value: HostPlaces | null;
  onChange: (next: HostPlaces) => void;
}) {
  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {OPTIONS.map((o) => (
        <PressScale
          key={o.key}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === o.key }}
          onPress={() => {
            if (value !== o.key) haptic('select');
            onChange(o.key);
          }}
          style={[styles.option, value === o.key && styles.selected]}
        >
          <View style={styles.blocks}>
            {o.blocks.map((height, i) => (
              <View key={i} style={[styles.block, { height }]} />
            ))}
          </View>
          <Text style={styles.label}>{o.label}</Text>
          <Text style={styles.detail}>{o.detail}</Text>
        </PressScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  option: {
    padding: 20,
    gap: 4,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.lightGray,
  },
  selected: { borderColor: colors.softBlack, backgroundColor: colors.white },
  blocks: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 40, marginBottom: spacing.sm },
  block: { width: 18, backgroundColor: colors.softBlack },
  label: type.bodyStrong,
  detail: type.meta,
});
