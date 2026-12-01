import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Text } from '@/components/text';
import { useAuth } from '@/features/auth/context';
import { hostPlacesOf } from '@/features/auth/mode';
import { useBuildings } from '@/features/host/queries';
import { useSide } from '@/features/host/side';
import { groupByBuilding } from '@/features/host/tasks';
import { useMyListings } from '@/features/listings/queries';
import { LISTING_STATUS_LABELS, type ListingWithImages } from '@/features/listings/types';
import { useMyListingCases } from '@/features/verification/queries';
import { CASE_STATUS_LABELS } from '@/features/verification/types';
import { formatPrice } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUrl } from '@/lib/supabase';
import { colors, radius, spacing, type } from '@/theme';

export default function MyListingsScreen() {
  const { session } = useAuth();
  if (!session) return null;
  return <MyListings userId={session.user.id} />;
}

/**
 * The landlord's listings, by building for someone with several places. A row
 * only says what it is and where it stands; everything that can be done to a
 * listing is in its workspace (/manage/[id]).
 */
function MyListings({ userId }: { userId: string }) {
  const { session } = useAuth();
  const router = useRouter();
  const t = useT();
  const listings = useMyListings(userId);
  const cases = useMyListingCases(userId);
  const buildings = useBuildings(userId);
  // The hosting tab bar's header is black; the pushed screen's is white.
  const { hosting } = useSide();
  const several = hostPlacesOf(session) !== 'one';

  const sections = useMemo(() => {
    const all = listings.data ?? [];
    // While the grouping loads, or if it fails, everything shows ungrouped.
    const groups = several
      ? groupByBuilding(all, buildings.data?.buildings ?? [], buildings.data?.links ?? [])
      : all.length > 0
        ? [{ key: 'all', name: null, items: all }]
        : [];
    return groups.map((g) => ({
      key: g.key,
      // With nothing filed yet there is one group, and a heading would be noise.
      title: g.name ?? (groups.length > 1 ? t('Other places') : null),
      live: g.items.filter((l) => l.status === 'published').length,
      data: g.items,
    }));
  }, [listings.data, buildings.data, several, t]);

  const header = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New listing"
            hitSlop={12}
            onPress={() => router.push('/post')}
          >
            <Ionicons name="add" size={28} color={hosting ? colors.white : colors.softBlack} />
          </Pressable>
        ),
      }}
    />
  );

  if (listings.isPending)
    return (
      <>
        {header}
        <LoadingState label="Loading your listings…" />
      </>
    );
  if (listings.isError)
    return (
      <>
        {header}
        <ErrorState error={listings.error} onRetry={() => void listings.refetch()} />
      </>
    );

  function statusOf(l: ListingWithImages): string {
    const review = cases.data?.get(l.id);
    return l.status === 'pending_review' && review?.status === 'changes_requested'
      ? t(CASE_STATUS_LABELS.changes_requested)
      : t(LISTING_STATUS_LABELS[l.status]);
  }

  return (
    <>
      {header}
      <SectionList
        sections={sections}
        keyExtractor={(l) => l.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={listings.isRefetching}
            onRefresh={() => {
              void listings.refetch();
              void buildings.refetch();
            }}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="home-outline"
            title="No listings yet"
            message="Add your first place. It takes a few minutes."
            actionLabel="New listing"
            onAction={() => router.push('/post')}
          />
        }
        renderSectionHeader={({ section }) =>
          section.title ? (
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle} numberOfLines={1}>
                {section.title}
              </Text>
              <Text style={styles.meta}>
                {t('{live} of {total} live', { live: section.live, total: section.data.length })}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item: l }) => {
          const cover = l.listing_images[0];
          const live = l.status === 'published' || l.status === 'reserved';
          const waiting = l.status === 'rejected' || l.status === 'pending_review';
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${l.title}, ${statusOf(l)}`}
              onPress={() => router.push(`/manage/${l.id}`)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Image
                source={cover ? { uri: imageUrl(cover.storage_path) } : undefined}
                recyclingKey={l.id}
                transition={120}
                style={styles.thumb}
                contentFit="cover"
              />
              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={1}>
                  {l.title}
                </Text>
                <Text style={styles.meta}>{formatPrice(l.price_rwf)}</Text>
                <View style={styles.statusLine}>
                  {/* Filled, hollow or grey: told apart without any colour. */}
                  <View style={[styles.dot, live && styles.dotLive, waiting && styles.dotWaiting]} />
                  <Text style={styles.status}>{statusOf(l)}</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl, flexGrow: 1 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  sectionTitle: { ...type.h2, flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  pressed: { backgroundColor: colors.lightGray },
  thumb: { width: 88, height: 76, borderRadius: radius.md, backgroundColor: colors.lightGray },
  info: { flex: 1, gap: 2 },
  title: type.bodyStrong,
  meta: type.meta,
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 2 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.gold },
  dotLive: { backgroundColor: colors.softBlack },
  dotWaiting: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.softBlack },
  status: { ...type.label, color: colors.softBlack },
});
