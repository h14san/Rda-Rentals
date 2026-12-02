import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { FadeIn } from 'react-native-reanimated';
import { Text } from '@/components/text';

import { HeartButton } from '@/components/heart-button';
import { ImageStrip } from '@/components/image-strip';
import { PressScale } from '@/components/press';
import { CompactBadges } from '@/components/verification-badges';
import { listingFacts, type ListingWithImages } from '@/features/listings/types';
import { formatLocation, formatPrice, formatPriceCompact, timeAgo } from '@/lib/format';
import { imageUrl } from '@/lib/supabase';
import { colors, fontFamily, fontSize, radius, spacing, type } from '@/theme';

/**
 * Feed card, in two sizes.
 *
 * `compact` is the default on Explore: half the screen wide, so four to six
 * places are on screen at once and a long feed is a scan rather than a scroll.
 * It keeps only what decides whether to tap: the photo, the price, where it is
 * and what it is. The large card adds the title, the checks and when
 * availability was confirmed, for looking at fewer places more closely.
 *
 * Neither has a box. The photo is the card and the text sits under it.
 */
export function ListingCard({
  listing,
  onPress,
  favorite,
  compact,
}: {
  listing: ListingWithImages;
  onPress: () => void;
  /** Omitted where saving makes no sense, e.g. a landlord's own listings. */
  favorite?: { saved: boolean; onToggle: () => void };
  compact?: boolean;
}) {
  const cover = listing.listing_images?.[0];
  const facts = listingFacts(listing);
  const checked = (listing.listing_badges?.length ?? 0) > 0;

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${listing.title}, ${formatPrice(listing.price_rwf)} per month`}
      onPress={onPress}
      // Arriving results fade in rather than pop; the system reduce-motion
      // setting turns this off by itself.
      entering={FadeIn.duration(220)}
      style={compact ? styles.cardCompact : styles.card}
    >
      <View>
        {!compact && listing.listing_images.length > 1 ? (
          <ImageStrip
            key={listing.id}
            paths={listing.listing_images.map((i) => i.storage_path)}
            onPress={onPress}
          />
        ) : cover ? (
          <Image
            source={{ uri: imageUrl(cover.storage_path) }}
            style={compact ? styles.imageCompact : styles.image}
            contentFit="cover"
            // Fades in over the placeholder instead of popping, which reads far
            // better when images arrive slowly.
            transition={200}
            recyclingKey={listing.id}
            placeholder={{ blurhash: 'L6PZfSjE.AyE_3t7t7R**0o#DgR4' }}
          />
        ) : (
          <View style={[compact ? styles.imageCompact : styles.image, styles.imageFallback]}>
            <Ionicons name="image-outline" size={compact ? 22 : 28} color={colors.muted} />
          </View>
        )}

        {favorite && (
          <View style={[styles.heart, compact && styles.heartCompact]}>
            <HeartButton saved={favorite.saved} onToggle={favorite.onToggle} small={compact} />
          </View>
        )}
      </View>

      {compact ? (
        <View style={styles.bodyCompact}>
          <View style={styles.priceLine}>
            <Text style={styles.priceCompact} numberOfLines={1}>
              {formatPriceCompact(listing.price_rwf)}
              <Text style={styles.perMonthCompact}> / mo</Text>
            </Text>
            {/* A shield only: which checks, and what they mean, is on the page. */}
            {checked && (
              <Ionicons
                name="shield-checkmark"
                size={14}
                color={colors.success}
                accessibilityLabel="Checked by Hano Homes"
              />
            )}
          </View>
          <Text style={styles.placeCompact} numberOfLines={1}>
            {formatLocation(listing.sector, listing.district)}
          </Text>
          <Text style={styles.metaCompact} numberOfLines={1}>
            {facts.slice(0, 2).join(' · ')}
          </Text>
        </View>
      ) : (
        <View style={styles.body}>
          <Text style={styles.price}>
            {formatPrice(listing.price_rwf)}
            <Text style={styles.perMonth}> / month</Text>
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {listing.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[formatLocation(listing.sector, listing.district), ...facts].join(' · ')}
          </Text>
          <CompactBadges badges={listing.listing_badges} />
          {!!listing.availability_confirmed_at && (
            <Text style={styles.confirmed} numberOfLines={1}>
              Availability confirmed {timeAgo(listing.availability_confirmed_at)}
            </Text>
          )}
        </View>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, marginBottom: spacing.xl },
  // The grid's row gap and gutter come from here, so the list needs no
  // per-column maths: each card pads half a gutter on both sides.
  cardCompact: {
    flex: 1,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.sm - 2,
    marginBottom: spacing.lg,
  },
  image: {
    width: '100%',
    // Slightly taller than 4:3. Rental interiors are shot in portrait on a
    // phone, and the extra height keeps a room readable instead of cropping it
    // to a letterbox.
    aspectRatio: 5 / 4,
    borderRadius: 20,
    backgroundColor: colors.lightGray,
  },
  imageCompact: {
    width: '100%',
    aspectRatio: 0.95,
    borderRadius: radius.lg,
    backgroundColor: colors.lightGray,
  },
  imageFallback: { alignItems: 'center', justifyContent: 'center' },

  heart: { position: 'absolute', top: 12, right: 12 },
  heartCompact: { top: spacing.sm, right: spacing.sm },

  body: { paddingTop: spacing.sm + 2, gap: 2 },
  // Price and "/ month" sit on one baseline, with the unit deliberately quiet:
  // the figure is what gets scanned, the unit only disambiguates it.
  price: type.price,
  perMonth: { ...type.meta, fontFamily: fontFamily.medium },
  title: { ...type.bodyStrong, color: colors.charcoal },
  meta: type.meta,
  confirmed: type.caption,

  bodyCompact: { paddingTop: spacing.sm, gap: 1 },
  priceLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  priceCompact: {
    flexShrink: 1,
    fontFamily: fontFamily.bold,
    fontSize: fontSize.md,
    lineHeight: 22,
    letterSpacing: -0.3,
    color: colors.softBlack,
  },
  perMonthCompact: { ...type.caption, fontFamily: fontFamily.medium },
  placeCompact: { ...type.label, color: colors.charcoal },
  metaCompact: type.caption,
});
