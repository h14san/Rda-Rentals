import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { colors, spacing, type } from '@/theme';

/**
 * After asking for, or booking, a place. The one moment in renting worth
 * celebrating, and also the moment someone asks "and now what?".
 */
export function BookingSent({ instant }: { instant: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const shown = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    shown.set(
      reduced
        ? withTiming(1, { duration: 150 })
        : withDelay(80, withSpring(1, { duration: 500, dampingRatio: 0.6 })),
    );
  }, [shown, reduced]);

  const mark = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.get()),
    transform: [{ scale: 0.8 + shown.get() * 0.2 }],
  }));

  const steps = instant
    ? [
        'The place is reserved for you.',
        'The exact address is now on the listing page.',
        'You and the landlord can now share phone numbers in the chat.',
      ]
    : [
        'The landlord has 72 hours to answer. We will notify you.',
        'If they accept, you confirm within 72 hours.',
        'Then you see the exact address, and can share phone numbers in the chat.',
      ];

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Animated.View style={[styles.mark, mark]}>
          <Ionicons name="checkmark" size={44} color={colors.white} />
        </Animated.View>
        <Text accessibilityRole="header" style={styles.title}>
          {instant ? 'It’s booked' : 'Request sent'}
        </Text>
        <View style={styles.steps}>
          {steps.map((s, i) => (
            <View key={s} style={styles.step}>
              <Text style={styles.number}>{String(i + 1)}</Text>
              <Text style={styles.text}>{s}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.caption}>
          No payment is taken in the app. Never pay before you have seen the place.
        </Text>
      </ScrollView>
      <View style={[styles.dock, { paddingBottom: insets.bottom + 12 }]}>
        <Button label="See your bookings" onPress={() => router.replace('/bookings')} />
        <Button label="Keep looking" variant="ghost" onPress={() => router.dismissTo('/')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.lg },
  mark: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softBlack,
  },
  title: type.hero,
  steps: { gap: spacing.md },
  step: { flexDirection: 'row', gap: spacing.md },
  number: { ...type.bodyStrong, width: 16 },
  text: { ...type.body, flex: 1 },
  caption: type.meta,
  dock: { paddingHorizontal: spacing.md, gap: 4 },
});
