import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ErrorState, LoadingState } from '@/components/states';
import { Text } from '@/components/text';
import { Button, TextField } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import { useBuildings, useSetBuilding } from '@/features/host/queries';
import { Alert } from '@/lib/alert';
import { haptic } from '@/lib/haptics';
import { colors, spacing, type } from '@/theme';

/** Which of the landlord's buildings a listing is filed under. Private to them. */
export default function BuildingScreen() {
  const { listingId } = useLocalSearchParams<{ listingId: string }>();
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const router = useRouter();
  const buildings = useBuildings(userId);
  const setBuilding = useSetBuilding(userId);
  const [name, setName] = useState('');

  if (!session) return null;
  if (buildings.isPending) return <LoadingState />;
  if (buildings.isError)
    return <ErrorState error={buildings.error} onRetry={() => void buildings.refetch()} />;

  const current = buildings.data.links.find((k) => k.listing_id === listingId)?.building_id ?? null;

  const choose = (to: { id: string } | { name: string } | null) =>
    setBuilding.mutate(
      { listingId, to },
      {
        onSuccess: () => {
          haptic('select');
          router.back();
        },
        onError: (e) => Alert.alert('Could not save', e.message),
      },
    );

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.meta}>
          Groups this listing with others at the same place. Renters never see it.
        </Text>
        <View>
          {[...buildings.data.buildings, null].map((b) => {
            const on = current === (b?.id ?? null);
            return (
              <Pressable
                key={b?.id ?? 'none'}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                disabled={setBuilding.isPending}
                onPress={() => choose(b ? { id: b.id } : null)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Text style={styles.label}>{b?.name ?? 'Not in a building'}</Text>
                {on && <Ionicons name="checkmark" size={22} color={colors.softBlack} />}
              </Pressable>
            );
          })}
        </View>
        <TextField
          label="New building"
          placeholder="Kimironko apartments"
          value={name}
          onChangeText={setName}
          maxLength={80}
          returnKeyType="done"
        />
        <Button
          label="Add to new building"
          disabled={!name.trim()}
          loading={setBuilding.isPending}
          onPress={() => choose({ name })}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: spacing.md, gap: spacing.lg },
  meta: type.meta,
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.lightGray },
  label: type.body,
});
