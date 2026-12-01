import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/text';
import { Alert } from '@/lib/alert';
import MapView, { Circle, Marker, PROVIDER_GOOGLE } from 'react-native-maps';

import { AskListing } from '@/components/ask-listing';
import { HeartButton } from '@/components/heart-button';
import { ImageCarousel } from '@/components/image-carousel';
import { ListingReviews } from '@/components/listing-reviews';
import { PressScale } from '@/components/press';
import { ErrorState, LoadingState } from '@/components/states';
import { Button, SectionTitle } from '@/components/ui';
import { BadgeList } from '@/components/verification-badges';
import { useAuth } from '@/features/auth/context';
import { useFavoriteControl } from '@/features/listings/favorites';
import { useListingDetail } from '@/features/listings/queries';
import {
  LISTING_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  listingTermRows,
} from '@/features/listings/types';
import { useBookingForPair } from '@/features/bookings/queries';
import { isActiveBooking } from '@/features/bookings/types';
import { useStartConversation } from '@/features/messaging/queries';
import { useMyListingSuspensions } from '@/features/moderation/queries';
import { AMENITY_LABELS, knownAmenities } from '@/lib/amenities';
import { formatLocation, formatPrice, timeAgo } from '@/lib/format';
import { APPROX_RADIUS_M, openInMaps } from '@/lib/maps';
import { colors, fontFamily, fontSize, radius, spacing, type } from '@/theme';
import { translate } from '@/lib/i18n';

/** Collapsed height for a long description, in lines. */
const DESCRIPTION_LINES = 6;

/** The bar under the status bar that appears once the photo has scrolled away. */
const BAR_HEIGHT = 52;

/**
 * Roughly the character count that fills DESCRIPTION_LINES on a phone.
 *
 * A heuristic rather than a real measurement: onTextLayout reports the
 * post-truncation line count on Android but the full count on iOS, so using it
 * would need a second hidden copy of the text to measure against. The cost of
 * being wrong here is only that "Read more" appears on a description that was
 * already fully visible.
 */
const DESCRIPTION_TRUNCATE_AT = 240;

export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const router = useRouter();
  // RLS returns only suspensions of the caller's own listings, so for anyone
  // but the owner this map is empty.
  const suspensions = useMyListingSuspensions(session?.user.id ?? '');
  const favorites = useFavoriteControl(session?.user.id ?? null);
  const startConversation = useStartConversation();
  // The viewer's own booking on this listing, if any. For the owner this finds
  // nothing: an owner cannot be the renter of their own listing.
  const myBooking = useBookingForPair(id, session?.user.id ?? null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const heroHeight = Math.round(width * 1.02);
  const barBottom = insets.top + BAR_HEIGHT;
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  // The photo drifts at less than half the page's speed and grows when pulled
  // past the top, so it reads as a thing behind the page.
  const heroStyle = useAnimatedStyle(() => {
    const y = scrollY.get();
    if (reduced) return {};
    return {
      transform: [
        { translateY: y > 0 ? y * 0.4 : y / 2 },
        { scale: y < 0 ? 1 - y / heroHeight : 1 },
      ],
    };
  });
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.get(),
      [heroHeight - barBottom - 64, heroHeight - barBottom - 24],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const { data: listing, isPending, isError, error, refetch } = useListingDetail(id);

  const backButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={({ pressed }) => [
        styles.round,
        { position: 'absolute', zIndex: 4, top: insets.top + 4, left: spacing.md },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Ionicons name="chevron-back" size={22} color={colors.softBlack} />
    </Pressable>
  );

  if (isPending || isError)
    return (
      <View style={styles.container}>
        {backButton}
        {isPending ? (
          <LoadingState label="Loading listing…" />
        ) : (
          <ErrorState error={error} onRetry={() => void refetch()} />
        )}
      </View>
    );

  const location = formatLocation(listing.sector, listing.district);
  const isOwner = session?.user.id === listing.owner_id;
  // Non-null only for the owner and for the renter of a confirmed booking
  // (rules 3 and 4); RLS hides the row from everyone else.
  const exact = listing.listing_locations;
  const booking = myBooking.data ?? null;
  const hasLiveBooking = !!booking && isActiveBooking(booking.status);
  const exactPin =
    exact?.latitude != null && exact.longitude != null
      ? { latitude: exact.latitude, longitude: exact.longitude }
      : null;
  const approxCenter =
    listing.approx_latitude !== null && listing.approx_longitude !== null
      ? { latitude: listing.approx_latitude, longitude: listing.approx_longitude }
      : null;
  const identityCheckedAt =
    listing.profiles?.profile_badges?.find((b) => b.kind === 'identity_checked')
      ?.checked_at ?? null;


  function openConversation() {
    startConversation.mutate(listing!.id, {
      onSuccess: (conversationId) => router.push(`/conversation/${conversationId}`),
      onError: (e) => Alert.alert('Could not open the conversation', e.message),
    });
  }
  const heart = isOwner ? undefined : favorites.propsFor(listing.id);
  // A listing that is no longer live can be unsaved but not saved: the
  // database only accepts favorites on published listings.
  const canSave = !!heart && (heart.saved || listing.status === 'published');

  // The same facts the card shows, one icon each, so the row reads at a glance.
  const stats: { icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
    { icon: 'home-outline', label: PROPERTY_TYPE_LABELS[listing.property_type] },
    ...(listing.bedrooms !== null && listing.bedrooms > 0
      ? [
          {
            icon: 'bed-outline' as const,
            label: translate(listing.bedrooms === 1 ? '{n} bed' : '{n} beds', { n: listing.bedrooms }),
          },
        ]
      : []),
    ...(listing.bathrooms !== null
      ? [
          {
            icon: 'water-outline' as const,
            label: translate(listing.bathrooms === 1 ? '{n} bath' : '{n} baths', { n: listing.bathrooms }),
          },
        ]
      : []),
    ...(listing.size_sqm !== null
      ? [{ icon: 'resize-outline' as const, label: `${listing.size_sqm} m²` }]
      : []),
    {
      icon: 'cube-outline',
      label: listing.furnished ? 'Furnished' : 'Unfurnished',
    },
  ];

  const suspension =
    listing.status === 'suspended' ? suspensions.data?.get(listing.id) : undefined;
  const amenities = knownAmenities(listing.amenities);

  return (
    <View style={styles.container}>
      {/* The title and price arrive as the photo leaves. */}
      <Animated.View
        style={[styles.bar, { height: barBottom, paddingTop: insets.top }, barStyle]}
        pointerEvents="none"
      >
        <Text style={styles.barTitle} numberOfLines={1}>
          {listing.title}
        </Text>
        <Text style={styles.barPrice}>{formatPrice(listing.price_rwf)}</Text>
      </Animated.View>
      {backButton}
      {canSave && heart && (
        <View style={[styles.save, { top: insets.top + 4 }]}>
          <HeartButton saved={heart.saved} onToggle={heart.onToggle} />
        </View>
      )}

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.scroll}
      >
        <Animated.View style={heroStyle}>
          <ImageCarousel
            paths={listing.listing_images.map((i) => i.storage_path)}
            height={heroHeight}
          />
        </Animated.View>

        <View style={styles.body}>
          <View style={styles.headerBlock}>
            <Text style={styles.title}>{listing.title}</Text>
            <Text style={styles.location}>{location}</Text>
            {!!exact?.address && (
              <Text style={styles.address}>
                {exact.address} ·{' '}
                {isOwner ? 'only you can see this' : 'shared with you for your booking'}
              </Text>
            )}
            <Text style={styles.posted}>
              {translate('Posted {ago}', { ago: timeAgo(listing.created_at) })}
              {listing.status === 'published' && !!listing.availability_confirmed_at
                ? translate(' · Availability confirmed {ago}', { ago: timeAgo(listing.availability_confirmed_at) })
                : ''}
            </Text>
          </View>

          {listing.status !== 'published' && (
            <View style={styles.statusBanner}>
              <Text style={styles.statusText}>
                {translate('This listing is: {status}.', { status: translate(LISTING_STATUS_LABELS[listing.status]) })}
              </Text>
              {!!suspension && (
                <Text style={styles.statusNote}>
                  Hano Homes suspended it: {suspension.note}
                </Text>
              )}
            </View>
          )}

          <View style={styles.stats}>
            {stats.map((stat) => (
              <View key={stat.label} style={styles.stat}>
                <Ionicons name={stat.icon} size={24} color={colors.softBlack} />
                <Text style={styles.statText}>{stat.label}</Text>
              </View>
            ))}
          </View>

          <AskListing
            listingId={listing.id}
            onMessageLandlord={isOwner ? undefined : openConversation}
          />

          <View style={styles.section}>
            <SectionTitle>What Hano Homes checked</SectionTitle>
            <BadgeList badges={listing.listing_badges} identityCheckedAt={identityCheckedAt} />
          </View>

          <View style={styles.section}>
            <SectionTitle>Rental terms</SectionTitle>
            <View style={styles.terms}>
              {listingTermRows(listing).map((row) => (
                <View key={row.label} style={styles.termRow}>
                  <Text style={styles.termLabel}>{row.label}</Text>
                  <Text style={styles.termValue}>{row.value}</Text>
                </View>
              ))}
            </View>
          </View>

          {amenities.length > 0 && (
            <View style={styles.section}>
              <SectionTitle>Amenities</SectionTitle>
              <View style={styles.factRow}>
                {amenities.map((a) => (
                  <View key={a} style={styles.factPill}>
                    <Text style={styles.factText}>{AMENITY_LABELS[a]}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.mapCaption}>As stated by the landlord.</Text>
            </View>
          )}

          {!!listing.description && (
            <View style={styles.section}>
              <SectionTitle>About this place</SectionTitle>
              <Text
                style={styles.description}
                numberOfLines={descriptionExpanded ? undefined : DESCRIPTION_LINES}
              >
                {listing.description}
              </Text>
              {listing.description.length > DESCRIPTION_TRUNCATE_AT && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDescriptionExpanded((v) => !v)}
                >
                  <Text style={styles.readMore}>
                    {descriptionExpanded ? 'Show less' : 'Read more'}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <ListingReviews listingId={listing.id} ownerId={listing.owner_id} />

          {!!listing.profiles && (
            <View style={styles.section}>
              <SectionTitle>Listed by</SectionTitle>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/user/${listing.owner_id}`)}
                style={({ pressed }) => [styles.landlordRow, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.termValue}>
                  {listing.profiles.full_name ?? 'Hano Homes user'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            </View>
          )}

          {exactPin && Platform.OS !== 'web' && (
            <View style={styles.section}>
              <SectionTitle>Location</SectionTitle>
              {/*
                The map stays non-interactive (pointerEvents none) so panning it
                cannot fight the page's vertical scroll, and the whole thing is
                a button instead. A map you can neither pan nor tap is a dead
                end, which is what this was.
              */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open this location in Maps"
                onPress={() =>
                  void openInMaps(exactPin.latitude, exactPin.longitude, listing.title)
                }
                style={({ pressed }) => [styles.mapWrap, pressed && { opacity: 0.85 }]}
              >
                <MapView
                  // Force Google on both platforms so a pin looks identical
                  // everywhere; Apple Maps has thinner coverage of Kigali
                  // sector-level detail.
                  provider={PROVIDER_GOOGLE}
                  style={styles.map}
                  pointerEvents="none"
                  initialRegion={{ ...exactPin, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
                >
                  <Marker coordinate={exactPin} title={listing.title} />
                </MapView>

                <View style={styles.mapHint}>
                  <Ionicons name="navigate-outline" size={14} color={colors.white} />
                  <Text style={styles.mapHintText}>Open in Maps</Text>
                </View>
              </Pressable>
              <Text style={styles.mapCaption}>
                {isOwner
                  ? 'Tenants see an approximate area, not this pin, until a booking is confirmed.'
                  : 'The exact location, shared with you because your booking is confirmed.'}
              </Text>
            </View>
          )}

          {!isOwner && !exactPin && approxCenter && Platform.OS !== 'web' && (
            <View style={styles.section}>
              <SectionTitle>Approximate area</SectionTitle>
              {/*
                No "Open in Maps" here: navigating to the circle's centre would
                lead a tenant to the wrong street with confidence.
              */}
              <View style={styles.mapWrap}>
                <MapView
                  provider={PROVIDER_GOOGLE}
                  style={styles.map}
                  pointerEvents="none"
                  initialRegion={{ ...approxCenter, latitudeDelta: 0.025, longitudeDelta: 0.025 }}
                >
                  <Circle
                    center={approxCenter}
                    radius={APPROX_RADIUS_M}
                    strokeColor={colors.charcoal}
                    strokeWidth={1.5}
                    fillColor="rgba(31,41,55,0.12)"
                  />
                </MapView>
              </View>
              <Text style={styles.mapCaption}>
                The property is somewhere in this circle. The exact address is
                shared once a booking is confirmed.
              </Text>
            </View>
          )}

          {!isOwner && (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/report',
                  params: { type: 'listing', id: listing.id },
                })
              }
              style={styles.reportLink}
            >
              <Ionicons name="flag-outline" size={16} color={colors.muted} />
              <Text style={styles.reportText}>Report this listing</Text>
            </Pressable>
          )}
        </View>
      </Animated.ScrollView>

      {/* The owner has nobody to message. For everyone else this is the only
          way to reach the landlord: there is no number to show (rule 1). */}
      {!isOwner && (
        <View style={[styles.cta, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.ctaText}>
            {/* The currency goes under the figure: with it on one line a
                six-figure rent is cut off beside two buttons. */}
            <Text
              style={styles.price}
              numberOfLines={1}
              accessibilityLabel={translate('{price} per month', {
                price: formatPrice(listing.price_rwf),
              })}
            >
              {new Intl.NumberFormat('en-US').format(listing.price_rwf)}
            </Text>
            <Text style={styles.perMonth}>{translate('RWF per month')}</Text>
          </View>
          {hasLiveBooking || listing.status === 'published' ? (
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Message landlord"
              disabled={startConversation.isPending}
              onPress={openConversation}
              style={styles.messageButton}
            >
              <Ionicons name="chatbubble-outline" size={22} color={colors.softBlack} />
            </PressScale>
          ) : (
            <Button
              label="Message"
              variant="secondary"
              loading={startConversation.isPending}
              onPress={openConversation}
            />
          )}
          {hasLiveBooking ? (
            <Button
              label="Your booking"
              style={styles.ctaPrimary}
              onPress={() => router.push('/bookings')}
            />
          ) : (
            // Only a live listing can be booked; the server refuses the rest.
            listing.status === 'published' && (
              <Button
                label={listing.instant_book_enabled ? 'Book' : 'Request to book'}
                style={styles.ctaPrimary}
                onPress={() => router.push(`/book/${listing.id}`)}
              />
            )
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  scroll: { paddingBottom: spacing.xl },
  // Rides up over the photo, rounded, like a sheet laid on it.
  body: {
    marginTop: -24,
    padding: spacing.md,
    paddingTop: spacing.lg,
    gap: spacing.lg + 4,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.white,
  },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 3,
    paddingHorizontal: 72,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  barTitle: { ...type.label, color: colors.softBlack },
  barPrice: type.caption,
  save: { position: 'absolute', zIndex: 4, right: spacing.md },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  messageButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lightGray,
  },

  headerBlock: { gap: 2 },
  price: type.price,
  perMonth: type.meta,
  title: type.h1,
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  stat: { width: '33.33%', gap: 6 },
  statText: { ...type.meta, color: colors.softBlack },
  location: type.body,
  address: type.meta,
  posted: {
    ...type.caption,
    marginTop: spacing.xs,
  },

  statusBanner: {
    backgroundColor: colors.lightGray,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  statusText: {
    ...type.label,
    color: colors.charcoal,
  },

  statusNote: { ...type.meta, marginTop: spacing.xs },
  landlordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.lightGray,
  },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  reportText: { ...type.meta, textDecorationLine: 'underline' },

  factRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  factPill: {
    backgroundColor: colors.lightGray,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  factText: type.label,

  section: { gap: spacing.sm },
  // Open rows on hairlines: a box would be a fourth kind of thing on the page.
  terms: {},
  termRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 48,
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  termLabel: type.meta,
  termValue: type.bodyStrong,
  description: type.body,
  readMore: {
    fontSize: fontSize.sm,
    fontFamily: fontFamily.semibold,
    color: colors.softBlack,
  },
  mapWrap: {
    position: 'relative',
    borderRadius: 20,
    overflow: 'hidden',
  },
  map: { width: '100%', height: 200 },
  mapCaption: type.caption,
  mapHint: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  mapHintText: {
    color: colors.white,
    fontSize: fontSize.xs,
    fontFamily: fontFamily.semibold,
  },

  cta: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
  ctaText: { flex: 1 },
  ctaPrimary: { paddingHorizontal: 22 },
});
