import { Ionicons } from '@expo/vector-icons';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState, type ComponentType } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/text';
import { Alert } from '@/lib/alert';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionSheet } from '@/components/action-sheet';
import { FeedMap } from '@/components/feed-map';
import { ListingCard } from '@/components/listing-card';
import { EmptyState, ErrorState, ListingCardSkeleton } from '@/components/states';
import { useAuth } from '@/features/auth/context';
import { useSide } from '@/features/host/side';
import { useSaveSearch } from '@/features/listings/extras';
import { useFavoriteControl } from '@/features/listings/favorites';
import { useFilters } from '@/features/listings/filters-context';
import {
  SORT_LABELS,
  useListingsFeed,
  type SortOrder,
} from '@/features/listings/queries';
import { isEmptyResult, useSmartSearch } from '@/features/listings/smart-search';
import { activeFilterCount, filterSummary, type ListingWithImages } from '@/features/listings/types';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { MAPS_AVAILABLE } from '@/lib/maps';
import { colors, fontFamily, radius, spacing, type } from '@/theme';

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as ComponentType<FlashListProps<ListingWithImages>>,
);

const SORT_OPTIONS: SortOrder[] = ['newest', 'price_asc', 'price_desc', 'confirmed'];

/**
 * How the results are laid out. The grid is the default: two places across,
 * so five or six are on screen at once and a long feed can be scanned. The
 * large cards show one place at a time with its title and checks.
 */
type Layout = 'grid' | 'large' | 'map';

const LAYOUTS: { key: Layout; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { key: 'grid', icon: 'grid-outline', label: 'Grid' },
  { key: 'large', icon: 'square-outline', label: 'Large photos' },
  { key: 'map', icon: 'map-outline', label: 'Map' },
];

/**
 * This is the tab group's first route, so it is where the app opens. On the
 * hosting side it hands over to Today, which is that side's first screen.
 */
export default function ExploreTab() {
  const { hosting } = useSide();
  if (hosting) return <Redirect href="/today" />;
  return <FeedScreen />;
}

function FeedScreen() {
  const router = useRouter();
  const {
    filters,
    setFilters,
    resetFilters,
    sort,
    setSort,
    interpretation,
    setInterpretation,
  } = useFilters();

  const [searchText, setSearchText] = useState('');
  const [layout, setLayout] = useState<Layout>('grid');
  const [sortOpen, setSortOpen] = useState(false);
  // The search stays; the row under it slides away as the list is read and
  // comes back on the first pull the other way. Transforms only, on the UI
  // thread, so it cannot stutter behind a busy list.
  const [barHeight, setBarHeight] = useState(0);
  const [lowerHeight, setLowerHeight] = useState(0);
  const scrollY = useSharedValue(0);
  const tucked = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    const y = Math.max(0, e.contentOffset.y);
    // The bounce at the end of the list is not someone scrolling back up.
    const end = e.contentSize.height - e.layoutMeasurement.height;
    if (y <= end || y < lowerHeight) {
      tucked.set(Math.min(Math.max(tucked.get() + y - scrollY.get(), 0), Math.min(lowerHeight, y)));
    }
    scrollY.set(y);
  });
  const lowerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -tucked.get() }],
    opacity: interpolate(tucked.get(), [0, lowerHeight * 0.8 || 1], [1, 0], Extrapolation.CLAMP),
  }));
  const searchStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(tucked.get(), [0, lowerHeight || 1], [1, 0.95], Extrapolation.CLAMP) },
    ],
  }));
  const ruleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -tucked.get() }],
    opacity: interpolate(scrollY.get(), [0, 12], [0, 1], Extrapolation.CLAMP),
  }));
  /** A new list starts at its top, so the header must be showing. */
  const showHeader = () => {
    scrollY.set(0);
    tucked.set(withTiming(0, { duration: 150 }));
  };
  const t = useT();
  const smartSearch = useSmartSearch();
  const { session } = useAuth();
  const favorites = useFavoriteControl(session?.user.id ?? null);
  const saveSearch = useSaveSearch(session?.user.id ?? '');

  function runSmartSearch() {
    const query = searchText.trim();
    if (!query || smartSearch.isPending) return;

    smartSearch.mutate(query, {
      onSuccess: (result) => {
        if (isEmptyResult(result)) {
          // Applying an all-null filter would silently reset the feed and look
          // like the search did nothing.
          Alert.alert(
            'No filters found',
            'Try naming a price, area, or property type — for example "2 bedroom in Remera under 300,000".',
          );
          return;
        }
        haptic('success');
        showHeader();
        setFilters(result.filters);
        setInterpretation(result.interpretation || null);
      },
      onError: (error) => Alert.alert('Search failed', error.message),
    });
  }

  function clearSearch() {
    setSearchText('');
    showHeader();
    resetFilters();
  }

  const {
    data,
    isPending,
    isError,
    error,
    refetch,
    isRefetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useListingsFeed(filters, sort);

  const listings = useMemo(() => data?.pages.flatMap((p) => p.rows) ?? [], [data]);
  const total = data?.pages[0]?.total ?? 0;
  const filterCount = activeFilterCount(filters);
  // Only the list slides under the header; everything else sits below it.
  const scrolls = !isPending && !isError && listings.length > 0 && layout !== 'map';
  // Read back off the Filters object the query ran with, so what is shown is
  // what was searched, whichever path set it.
  const chips = filterSummary(filters);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.body}>
      <View style={styles.bar} onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
        <Animated.View style={[styles.searchLine, searchStyle]}>
          {/* One raised pill, the way a search bar reads on every phone. The
              text in it is the quick way to filter: type what you want and the
              filters are set for you. */}
          <View style={styles.searchPill}>
            <Ionicons name="sparkles-outline" size={18} color={colors.softBlack} />
            <TextInput
              style={styles.searchInput}
              value={searchText}
              onChangeText={setSearchText}
              placeholder={t('Try: studio in Kimironko')}
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              onSubmitEditing={runSmartSearch}
              editable={!smartSearch.isPending}
              accessibilityLabel="Search rentals in your own words"
            />
            {smartSearch.isPending ? (
              <ActivityIndicator size="small" color={colors.muted} />
            ) : searchText.length > 0 ? (
              <Pressable
                onPress={clearSearch}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              filterCount > 0 ? `Filters, ${filterCount} active` : 'Filters'
            }
            onPress={() => router.push('/filters')}
            style={({ pressed }) => [
              styles.filterButton,
              filterCount > 0 && styles.filterButtonActive,
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="options-outline" size={20} color={colors.softBlack} />
            {filterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{filterCount}</Text>
              </View>
            )}
          </Pressable>
        </Animated.View>
      </View>

      <Animated.View
        style={[styles.lower, { top: barHeight }, lowerStyle]}
        onLayout={(e) => setLowerHeight(e.nativeEvent.layout.height)}
      >
        {!!interpretation && (
          <Text style={styles.interpretation} numberOfLines={2}>
            {interpretation}
          </Text>
        )}

        {chips.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeRow}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
              onPress={clearSearch}
              style={[styles.activeChip, styles.clearChip]}
            >
              <Ionicons name="close" size={14} color={colors.white} />
              <Text style={[styles.activeChipText, styles.clearChipText]}>{t('Clear')}</Text>
            </Pressable>
            {chips.map((chip) => (
              <View key={chip} style={styles.activeChip}>
                <Text style={styles.activeChipText}>{chip}</Text>
              </View>
            ))}
            {/* Named after its own chips, so there is nothing to type. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save this search and get alerts"
              disabled={saveSearch.isPending}
              onPress={() =>
                saveSearch.mutate(
                  { name: chips.join(', '), filters },
                  {
                    onSuccess: () =>
                      Alert.alert(
                        'Search saved',
                        'We will notify you when a new rental matches. Find it under Saved searches on your profile.',
                      ),
                    onError: (e) => Alert.alert('Not saved', e.message),
                  },
                )
              }
              style={[styles.activeChip, styles.saveChip]}
            >
              <Ionicons name="notifications-outline" size={14} color={colors.softBlack} />
              <Text style={styles.activeChipText}>{t('Save search')}</Text>
            </Pressable>
          </ScrollView>
        )}

        {!isPending && !isError && (
          <View style={styles.resultRow}>
            <Text style={styles.resultCount}>
              {total === 0
                ? t('No rentals')
                : total === 1
                  ? t('1 rental')
                  : t('{n} rentals', { n: total })}
            </Text>

            <View style={styles.resultActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Sort: ${SORT_LABELS[sort]}. Opens the sort options.`}
                onPress={() => setSortOpen(true)}
                style={({ pressed }) => [styles.pillButton, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.pillLabel}>{t(SORT_LABELS[sort])}</Text>
                <Ionicons name="chevron-down" size={14} color={colors.charcoal} />
              </Pressable>

              <View style={styles.segmented} accessibilityRole="tablist">
                {LAYOUTS.map((option) => (
                  <Pressable
                    key={option.key}
                    accessibilityRole="tab"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: layout === option.key }}
                    onPress={() => {
                      haptic('select');
                      showHeader();
                      setLayout(option.key);
                    }}
                    style={[styles.segment, layout === option.key && styles.segmentOn]}
                  >
                    <Ionicons
                      name={option.icon}
                      size={16}
                      color={layout === option.key ? colors.white : colors.charcoal}
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        )}
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[styles.headerRule, { top: barHeight + lowerHeight }, ruleStyle]}
      />

      <View style={[styles.fill, !scrolls && { paddingTop: barHeight + lowerHeight }]}>
      {isPending ? (
        <View style={layout === 'large' ? styles.listPadding : styles.skeletonGrid}>
          {[0, 1, 2, 3].map((i) => (
            <ListingCardSkeleton key={i} compact={layout !== 'large'} />
          ))}
        </View>
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : listings.length === 0 ? (
        <EmptyState
          title="No rentals match"
          message={
            filterCount > 0
              ? 'Try widening your price range or clearing a filter.'
              : 'There are no live listings yet. Be the first to post one.'
          }
          actionLabel={filterCount > 0 ? 'Clear filters' : undefined}
          onAction={filterCount > 0 ? clearSearch : undefined}
        />
      ) : layout === 'map' && !MAPS_AVAILABLE ? (
        <EmptyState
          icon="map-outline"
          title="Map unavailable"
          message="This build of the app has no map. Use the list instead."
        />
      ) : layout === 'map' ? (
        <FeedMap
          filters={filters}
          sort={sort}
          onOpen={(id) => router.push(`/listing/${id}`)}
        />
      ) : (
        <AnimatedFlashList
          onScroll={onScroll}
          scrollEventThrottle={16}
          progressViewOffset={barHeight + lowerHeight}
          showsVerticalScrollIndicator={false}
          // Remounted when the column count changes; a list cannot re-flow
          // between one and two columns in place.
          key={layout}
          numColumns={layout === 'grid' ? 2 : 1}
          data={listings}
          keyExtractor={(item) => item.id}
          extraData={favorites.savedIds}
          renderItem={({ item }) => (
            <ListingCard
              compact={layout === 'grid'}
              listing={item}
              onPress={() => router.push(`/listing/${item.id}`)}
              favorite={
                item.owner_id === session?.user.id
                  ? undefined
                  : favorites.propsFor(item.id)
              }
            />
          )}
          contentContainerStyle={{
            ...(layout === 'grid' ? styles.gridContent : styles.listContent),
            paddingTop: barHeight + lowerHeight + spacing.sm,
          }}
          onRefresh={() => void refetch()}
          refreshing={isRefetching}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          ListFooterComponent={
            isFetchingNextPage ? (
              <ActivityIndicator style={styles.footer} color={colors.muted} />
            ) : null
          }
        />
      )}
      </View>
      </View>

      {/* A list to choose from, not a button that cycles: the order someone
          wants should be one deliberate tap away, not up to three blind ones. */}
      <ActionSheet
        visible={sortOpen}
        onClose={() => setSortOpen(false)}
        title="Sort by"
        actions={SORT_OPTIONS.map((option) => ({
          label: SORT_LABELS[option],
          selected: sort === option,
          onPress: () => {
            showHeader();
            setSort(option);
          },
        }))}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  body: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  // Above the row that slides up behind it.
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 3,
    paddingVertical: spacing.sm,
    backgroundColor: colors.white,
  },
  lower: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2,
    paddingTop: 4,
    paddingBottom: 12,
    gap: 12,
    backgroundColor: colors.white,
  },
  headerRule: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10 },
  searchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.lightGray,
  },
  searchInput: { flex: 1, ...type.body, paddingVertical: 0 },
  filterButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lightGray,
  },
  filterButtonActive: { borderColor: colors.softBlack, borderWidth: 1.5 },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softBlack,
  },
  filterBadgeText: {
    fontFamily: fontFamily.bold,
    fontSize: 11,
    color: colors.white,
  },
  interpretation: {
    ...type.meta,
    color: colors.charcoal,
    paddingHorizontal: spacing.md,
  },
  activeRow: { paddingHorizontal: spacing.md, gap: spacing.sm },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.lightGray,
  },
  activeChipText: type.label,
  clearChip: { backgroundColor: colors.softBlack },
  saveChip: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.softBlack },
  clearChipText: { color: colors.white },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
  },
  resultCount: type.bodyStrong,
  resultActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    backgroundColor: colors.lightGray,
    borderRadius: radius.pill,
  },
  pillLabel: type.label,
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.lightGray,
    borderRadius: radius.pill,
    padding: 2,
  },
  segment: { paddingHorizontal: spacing.sm + 4, paddingVertical: 5, borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.softBlack },
  // Each compact card pads half a gutter on both sides, so the list supplies
  // the other half at the screen edges.
  gridContent: { paddingHorizontal: spacing.md - (spacing.sm - 2), paddingTop: spacing.md },
  listContent: { padding: spacing.md },
  listPadding: { padding: spacing.md },
  footer: { paddingVertical: spacing.lg },
});
