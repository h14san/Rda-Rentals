import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlacesPicker } from '@/components/places-picker';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import { hostPlacesOf, setHostPlaces, type HostPlaces } from '@/features/auth/mode';
import { useSide } from '@/features/host/side';
import { Alert } from '@/lib/alert';
import { colors, spacing, type } from '@/theme';

/**
 * "How many places do you rent out?" Asked once of someone switching to
 * hosting who was never asked at setup, and again from the hosting menu.
 */
export default function HostSetupScreen() {
  const { session } = useAuth();
  const { hosting, switchSide } = useSide();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [places, setPlaces] = useState<HostPlaces | null>(hostPlacesOf(session));
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!places) return;
    setSaving(true);
    try {
      await setHostPlaces(places);
      if (hosting) router.back();
      else switchSide(true);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>How many places do you rent out?</Text>
        <Text style={styles.meta}>
          This arranges your listings to match. You can change it later, and nothing is lost.
        </Text>
        <PlacesPicker value={places} onChange={setPlaces} />
      </ScrollView>
      <View style={[styles.dock, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button
          label={hosting ? 'Save' : 'Start hosting'}
          disabled={!places}
          loading={saving}
          onPress={() => void save()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: spacing.md, gap: spacing.md },
  title: type.h1,
  meta: type.meta,
  dock: { paddingHorizontal: spacing.md, paddingTop: 12 },
});
