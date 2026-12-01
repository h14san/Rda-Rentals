import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { PressScale } from '@/components/press';
import { ErrorState, LoadingState } from '@/components/states';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import { hostPlacesOf } from '@/features/auth/mode';
import { useMyBookings } from '@/features/bookings/queries';
import { BOOKING_MODE_COPY } from '@/features/bookings/types';
import { useBuildings, useListingSaves } from '@/features/host/queries';
import { SECTIONS, unfinishedSections, type Section } from '@/features/host/tasks';
import {
  useConfirmAvailability,
  useDeleteListing,
  useMyListings,
  useSetListingStatus,
} from '@/features/listings/queries';
import {
  LANDLORD_STATUS_ACTIONS,
  LISTING_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  REVIEW_REASON_LABELS,
  type ListingStatus,
} from '@/features/listings/types';
import { useInbox } from '@/features/messaging/queries';
import { useMyListingSuspensions } from '@/features/moderation/queries';
import { useMyListingCases, useResubmitListing } from '@/features/verification/queries';
import { CASE_STATUS_LABELS } from '@/features/verification/types';
import { Alert } from '@/lib/alert';
import { formatLocation, formatPrice, timeAgo } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { translate, useT } from '@/lib/i18n';
import { imageUrl } from '@/lib/supabase';
import { colors, radius, spacing, type } from '@/theme';

const LABELS: Record<Section, string> = {
  photos: 'Photos',
  basics: 'Title and rooms',
  price: 'Monthly rent',
  terms: 'Terms and amenities',
  description: 'Description',
  location: 'Location',
  booking: 'How people book',
};

export default function ManageListingScreen() {
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!session) return null;
  return <Workspace userId={session.user.id} id={id} />;
}

/**
 * One listing, for its landlord: how it is doing, the one thing to do next,
 * and a row for each part of it showing what that part says now.
 */
function Workspace({ userId, id }: { userId: string; id: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { session } = useAuth();
  const listings = useMyListings(userId);
  const cases = useMyListingCases(userId);
  const suspensions = useMyListingSuspensions(userId);
  const buildings = useBuildings(userId);
  const saves = useListingSaves(userId);
  const inbox = useInbox(userId);
  const bookings = useMyBookings(userId);
  const setStatus = useSetListingStatus(userId);
  const confirmAvailability = useConfirmAvailability(userId);
  const resubmit = useResubmitListing(userId);
  const deleteListing = useDeleteListing(userId);
  const [menuOpen, setMenuOpen] = useState(false);

  if (listings.isPending) return <LoadingState label="Loading listing…" />;
  if (listings.isError)
    return <ErrorState error={listings.error} onRetry={() => void listings.refetch()} />;

  const l = listings.data.find((x) => x.id === id);
  if (!l) return <ErrorState error={new Error(t('You can only edit your own listings.'))} />;

  const failed = (e: Error) => Alert.alert('That did not work', e.message);
  const done = () => haptic('success');
  const move = (status: ListingStatus) =>
    setStatus.mutate({ id, status }, { onError: failed, onSuccess: done });
  const edit = (section: Section) =>
    router.push({ pathname: '/listing/edit/[id]', params: { id, section } });

  const review =
    l.status === 'pending_review' || l.status === 'rejected' ? cases.data?.get(id) : undefined;
  const unfinished = unfinishedSections(l);
  const ready = SECTIONS.length - unfinished.length;

  /** Why it stands where it stands, in the landlord's terms. */
  const suspension = suspensions.data?.get(id)?.note;
  const note =
    review && review.status !== 'approved' && review.status !== 'submitted'
      ? (review.decision_note ?? t(CASE_STATUS_LABELS[review.status]))
      : l.status === 'suspended'
        ? suspension
          ? t('Suspended by Hano Homes: {note}', { note: suspension })
          : null
        : l.review_reason && l.status !== 'published'
          ? t(REVIEW_REASON_LABELS[l.review_reason])
          : l.status === 'published' && l.availability_confirmed_at
            ? t('Confirmed available {ago}', { ago: timeAgo(l.availability_confirmed_at) })
            : l.status === 'pending_review'
              ? t('Waiting for our team to review it.')
              : l.status === 'booking_pending'
                ? t('A request was accepted and is waiting to be confirmed.')
                : l.status === 'draft'
                  ? t('Only you can see it.')
                  : null;

  // The database turns this republish into a review request; the label must
  // not promise otherwise.
  const moves = (LANDLORD_STATUS_ACTIONS[l.status] ?? []).map((a) => ({
    ...a,
    label: a.to === 'published' && l.review_reason ? 'Submit for review' : a.label,
  }));

  const primary: { label: string; loading: boolean; run: () => void } | null =
    review?.status === 'changes_requested'
      ? {
          label: 'Send back for review',
          loading: resubmit.isPending,
          run: () => resubmit.mutate(id, { onError: failed, onSuccess: done }),
        }
      : l.status === 'published'
        ? {
            label: 'Still available',
            loading: confirmAvailability.isPending,
            run: () => confirmAvailability.mutate(id, { onError: failed, onSuccess: done }),
          }
        : moves[0]
          ? {
              label: moves[0].label,
              loading: setStatus.isPending,
              run: () => move(moves[0].to),
            }
          : null;

  const menu: SheetAction[] = [
    { label: 'See it as a renter', onPress: () => router.push(`/listing/${id}`) },
    ...moves
      .filter((m) => m.label !== primary?.label)
      .map((m) => ({ label: m.label, onPress: () => move(m.to) })),
    {
      label: 'Delete',
      destructive: true,
      onPress: () =>
        Alert.alert(
          'Delete listing',
          translate('"{title}" and its photos will be removed permanently.', { title: l.title }),
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () =>
                deleteListing.mutate(id, { onError: failed, onSuccess: () => router.back() }),
            },
          ],
        ),
    },
  ];

  const building = buildings.data?.buildings.find(
    (b) => b.id === buildings.data.links.find((k) => k.listing_id === id)?.building_id,
  );
  const cover = l.listing_images[0];
  const count = (n: number | undefined) => (n === undefined ? '–' : String(n));
  const stats = [
    { n: count(saves.data?.get(id)), label: 'saves' },
    { n: count(inbox.data?.filter((c) => c.listing_id === id).length), label: 'chats' },
    {
      n: count(
        bookings.data?.filter((b) => b.listing_id === id && b.landlord_id === userId).length,
      ),
      label: 'requests',
    },
  ];

  const stated = (n: number | null, text: (n: number) => string) => (n === null ? null : text(n));
  const values: Record<Section, string> = {
    photos: t('{n} of 8', { n: l.listing_images.length }),
    basics: [
      l.title,
      t(PROPERTY_TYPE_LABELS[l.property_type]),
      stated(l.bedrooms, (n) => (n === 0 ? t('Studio') : t('{n} bedrooms', { n }))),
    ]
      .filter(Boolean)
      .join(', '),
    price: formatPrice(l.price_rwf),
    terms:
      [
        stated(l.deposit_rwf, (n) => t('{price} deposit', { price: formatPrice(n) })),
        stated(l.min_rental_months, (n) => t('{n} months minimum', { n })),
        l.amenities.length > 0 ? t('{n} amenities', { n: l.amenities.length }) : null,
      ]
        .filter(Boolean)
        .join(', ') || t('Not stated'),
    description: l.description?.trim() || t('Not written yet'),
    location: formatLocation(l.sector, l.district),
    booking: [
      l.request_to_book_enabled ? t(BOOKING_MODE_COPY.request.label) : null,
      l.instant_book_enabled ? t(BOOKING_MODE_COPY.instant.label) : null,
    ]
      .filter(Boolean)
      .join(', '),
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: l.title,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Listing options"
              hitSlop={12}
              onPress={() => setMenuOpen(true)}
            >
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.softBlack} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={listings.isRefetching}
            onRefresh={() => {
              for (const q of [listings, cases, saves, inbox, bookings]) void q.refetch();
            }}
          />
        }
      >
        <PressScale accessibilityRole="button" accessibilityLabel="Edit photos" onPress={() => edit('photos')}>
          <Image
            source={cover ? { uri: imageUrl(cover.storage_path) } : undefined}
            style={styles.cover}
            contentFit="cover"
            transition={160}
          />
        </PressScale>

        <View style={styles.status}>
          <Text style={styles.h2}>{LISTING_STATUS_LABELS[l.status]}</Text>
          {!!note && <Text style={styles.meta}>{note}</Text>}
        </View>

        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Text style={styles.statNumber}>{s.n}</Text>
              <Text style={styles.meta}>{s.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.progress}>
          <View style={styles.progressTop}>
            <Text style={styles.strong}>
              {unfinished.length === 0
                ? t('Complete')
                : t('{n} of {total} ready', { n: ready, total: SECTIONS.length })}
            </Text>
            {unfinished.length > 0 && (
              <Pressable accessibilityRole="button" hitSlop={12} onPress={() => edit(unfinished[0])}>
                <Text style={styles.link}>{t('Next: {section}', { section: t(LABELS[unfinished[0]]) })}</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${(ready / SECTIONS.length) * 100}%` }]} />
          </View>
        </View>

        <View style={styles.rows}>
          {SECTIONS.map((s) => (
            <Row
              key={s}
              label={t(LABELS[s])}
              value={values[s]}
              todo={unfinished.includes(s)}
              onPress={() => edit(s)}
            />
          ))}
          {(hostPlacesOf(session) !== 'one' || !!building) && (
            <Row
              label={t('Building')}
              value={building?.name ?? t('Not in a building. Only you see this.')}
              onPress={() =>
                router.push({ pathname: '/building/[listingId]', params: { listingId: id } })
              }
            />
          )}
        </View>
      </ScrollView>

      {primary && (
        <View style={[styles.dock, { paddingBottom: insets.bottom + 12 }]}>
          <Button label={primary.label} loading={primary.loading} onPress={primary.run} />
        </View>
      )}

      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={l.title}
        actions={menu}
      />
    </View>
  );
}

function Row({
  label,
  value,
  todo,
  onPress,
}: {
  label: string;
  value: string;
  todo?: boolean;
  onPress: () => void;
}) {
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}${todo ? `, ${t('Add more')}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.rowText}>
        <Text style={styles.strong}>{label}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {value}
        </Text>
      </View>
      {todo && <Text style={styles.todo}>Add more</Text>}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { paddingBottom: spacing.xl },
  cover: {
    height: 208,
    marginHorizontal: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.lightGray,
  },
  status: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: 2 },
  h2: type.h2,
  meta: type.meta,
  strong: type.bodyStrong,
  stats: { flexDirection: 'row', paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  stat: { flex: 1 },
  statNumber: { ...type.h1, fontSize: 26, lineHeight: 30, fontVariant: ['tabular-nums'] },
  progress: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: 10 },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  link: { ...type.label, color: colors.softBlack, textDecorationLine: 'underline' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.softBlack },
  rows: { marginTop: spacing.sm },
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.lightGray },
  rowText: { flex: 1, gap: 1 },
  todo: {
    ...type.caption,
    color: colors.softBlack,
    backgroundColor: colors.lightGray,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  dock: {
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
});
