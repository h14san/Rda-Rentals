import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { Text } from '@/components/text';

import { PressScale } from '@/components/press';
import { HeartButton } from '@/components/heart-button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import {
  COMPARE_MAX,
  COMPARE_MIN,
  savedChange,
  useSavedListings,
  useToggleFavorite,
  type SavedListing,
} from '@/features/listings/favorites';
import { formatLocation, formatPrice } from '@/lib/format';
import { imageUrl } from '@/lib/supabase';
import { colors, fontFamily, fontSize, radius, spacing, type } from '@/theme';
import { haptic } from '@/lib/haptics';
import { translate } from '@/lib/i18n';

export default function SavedScreen() {
  const { session } = useAuth();
  // Null for a render after sign-out; see ProfileScreen.
  if (!session) return null;
  return <SignedInSaved userId={session.user.id} />;
}

function SignedInSaved({ userId }: { userId: string }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const { data, isPending, isError, error, refetch, isRefetching } = useSavedListings(userId);
  const toggle = useToggleFavorite(userId);

  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  if (isPending) return <LoadingState label="Loading saved rentals…" />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;

  if (data.length === 0) {
    return (
      <EmptyState
        icon="heart-outline"
        title="Nothing saved yet"
        message="Tap the heart on a rental to keep it here. You will see if it gets rented or the price changes."
        actionLabel="Browse rentals"
        onAction={() => router.push('/')}
      />
    );
  }

  const comparable = data.filter((s) => s.listings !== null);

  function toggleSelected(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : current.length >= COMPARE_MAX
          ? current
          : [...current, id],
    );
  }

  function stopSelecting() {
    setSelecting(false);
    setSelected([]);
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.count}>
          {selecting
            ? translate('Choose {min} to {max} · {n} chosen', { min: COMPARE_MIN, max: COMPARE_MAX, n: selected.length })
            : translate('{n} saved', { n: data.length })}
        </Text>
        {/* A filled pill, not a text link: comparing is the reason to save
            more than one place, and nobody found it as a link. */}
        {comparable.length >= COMPARE_MIN && (
          <PressScale
            accessibilityRole="button"
            onPress={selecting ? stopSelecting : () => setSelecting(true)}
            style={[styles.comparePill, selecting && styles.comparePillQuiet]}
          >
            {!selecting && <Ionicons name="git-compare-outline" size={16} color={colors.white} />}
            <Text style={[styles.compareText, selecting && styles.compareTextQuiet]}>
              {selecting ? 'Cancel' : 'Compare'}
            </Text>
          </PressScale>
        )}
      </View>

      <Animated.ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
      >
        {data.map((saved, i) => (
          // Removing one closes the gap, so it is clear which one went.
          <Animated.View
            key={saved.listing_id}
            exiting={reduced ? undefined : FadeOut.duration(140)}
            layout={reduced ? undefined : LinearTransition.duration(200)}
          >
          {i > 0 && <View style={styles.rule} />}
          <SavedRow
            saved={saved}
            selecting={selecting}
            selected={selected.includes(saved.listing_id)}
            onPress={() => {
              if (selecting) {
                if (saved.listings) {
                  haptic('select');
                  toggleSelected(saved.listing_id);
                }
              } else if (saved.listings) {
                router.push(`/listing/${saved.listing_id}`);
              }
            }}
            onRemove={() => toggle.mutate({ listingId: saved.listing_id, save: false })}
          />
          </Animated.View>
        ))}
      </Animated.ScrollView>

      {selecting && (
        <View style={styles.footer}>
          <Button
            label={
              selected.length < COMPARE_MIN
                ? translate('Select at least {n}', { n: COMPARE_MIN })
                : translate('Compare {n}', { n: selected.length })
            }
            disabled={selected.length < COMPARE_MIN}
            onPress={() => {
              router.push({
                pathname: '/compare',
                params: { ids: selected.join(',') },
              });
              stopSelecting();
            }}
          />
        </View>
      )}
    </View>
  );
}

function SavedRow({
  saved,
  selecting,
  selected,
  onPress,
  onRemove,
}: {
  saved: SavedListing;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
  onRemove: () => void;
}) {
  const listing = saved.listings;
  const change = savedChange(saved);
  const cover = listing?.listing_images[0];
  const stillLive = listing?.status === 'published';

  return (
    <Pressable
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        selected && styles.rowSelected,
        pressed && { opacity: 0.9 },
      ]}
    >
      {cover ? (
        <Image
          source={{ uri: imageUrl(cover.storage_path) }}
          style={[styles.thumb, !stillLive && styles.thumbFaded]}
          contentFit="cover"
        />
      ) : (
        <View style={[styles.thumb, styles.thumbFallback]} />
      )}

      <View style={styles.info}>
        {listing ? (
          <>
            <Text style={styles.price}>{formatPrice(listing.price_rwf)}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {listing.title}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {formatLocation(listing.sector, listing.district)}
            </Text>
          </>
        ) : (
          <Text style={styles.meta}>This listing has been removed.</Text>
        )}
        {!!change && (
          <View style={[styles.badge, stillLive && styles.badgeNeutral]}>
            <Text style={[styles.badgeText, stillLive && styles.badgeTextNeutral]}>
              {change}
              {change.startsWith('Price') && saved.price_at_save !== null
                ? translate(' (was {price})', { price: formatPrice(saved.price_at_save) })
                : ''}
            </Text>
          </View>
        )}
      </View>

      {selecting ? (
        <Ionicons
          name={selected ? 'checkbox' : 'square-outline'}
          size={22}
          color={listing ? colors.softBlack : colors.border}
        />
      ) : (
        <HeartButton saved onToggle={onRemove} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  count: type.bodyStrong,
  comparePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlack,
  },
  comparePillQuiet: { backgroundColor: colors.lightGray },
  compareText: { ...type.label, color: colors.white },
  compareTextQuiet: { color: colors.charcoal },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  // Boxless rows on a hairline, like the inbox. Choosing for compare tints the
  // row instead of drawing a border round it.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    marginHorizontal: -spacing.sm,
    borderRadius: radius.lg,
  },
  rowSelected: { backgroundColor: colors.lightGray },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  thumb: {
    width: 112,
    height: 100,
    borderRadius: radius.lg,
    backgroundColor: colors.lightGray,
  },
  thumbFaded: { opacity: 0.5 },
  thumbFallback: { backgroundColor: colors.lightGray },
  info: { flex: 1, gap: 2 },
  price: {
    fontSize: fontSize.md,
    fontFamily: fontFamily.bold,
    color: colors.softBlack,
  },
  title: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.sm,
    color: colors.charcoal,
  },
  meta: type.meta,
  badge: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.charcoal,
  },
  badgeText: {
    fontSize: fontSize.xs,
    fontFamily: fontFamily.semibold,
    color: colors.white,
  },
  // A price change on a live listing is news, not a warning.
  badgeNeutral: { backgroundColor: colors.lightGray },
  badgeTextNeutral: { color: colors.charcoal },
  footer: {
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
});
