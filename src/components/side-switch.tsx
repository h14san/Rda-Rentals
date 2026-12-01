import { StyleSheet, View } from 'react-native';

import { PressScale } from '@/components/press';
import { Text } from '@/components/text';
import { colors, spacing, type } from '@/theme';

/**
 * The button between renting and hosting. Black on the renting side and pale
 * on the hosting side: it shows the side it leads to. The door in it is the
 * door the transition swings.
 */
export function SideSwitch({
  toHosting,
  detail,
  onPress,
}: {
  toHosting: boolean;
  detail: string;
  onPress: () => void;
}) {
  const ink = toHosting ? colors.white : colors.softBlack;
  const ground = toHosting ? colors.softBlack : colors.lightGray;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={toHosting ? 'Switch to hosting' : 'Switch to renting'}
      onPress={onPress}
      style={[styles.card, { backgroundColor: ground }]}
    >
      <View style={[styles.frame, { borderColor: ink }]}>
        <View style={[styles.leaf, { backgroundColor: ink }]}>
          <View style={[styles.knob, { backgroundColor: ground }]} />
        </View>
      </View>
      <View style={styles.text}>
        <Text style={[styles.label, { color: ink }]}>
          {toHosting ? 'Switch to hosting' : 'Switch to renting'}
        </Text>
        <Text style={[styles.detail, { color: toHosting ? '#C4C4C4' : colors.muted }]}>{detail}</Text>
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: 20,
    borderRadius: 24,
  },
  frame: { width: 38, height: 52, borderWidth: 2 },
  leaf: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 24,
    transformOrigin: 'left center',
    transform: [{ skewY: '10deg' }],
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 4,
  },
  knob: { width: 4, height: 4, borderRadius: 2 },
  text: { flex: 1, gap: 2 },
  label: { ...type.h2, fontSize: 19 },
  detail: type.meta,
});
