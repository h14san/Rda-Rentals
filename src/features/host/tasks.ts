import type { BookingRow } from '@/features/bookings/types';
import type { ListingRow, ListingWithImages, VerificationCaseRow } from '@/features/listings/types';

/**
 * What the hosting side works out from data it already has. No queries here,
 * so the rules can be tested without a database.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Mirrors expire_stale_listings(): 30 days, never counted from before the rule. */
const STALE_RULE_START = Date.parse('2026-11-23T00:00:00Z');

/** When an unconfirmed live listing pauses itself. */
export function pausesAt(l: Pick<ListingRow, 'availability_confirmed_at' | 'created_at'>): number {
  const from = Date.parse(l.availability_confirmed_at ?? l.created_at);
  return Math.max(from, STALE_RULE_START) + 30 * DAY;
}

export type HostTask =
  | { kind: 'request'; id: string; booking: TaskBooking; hoursLeft: number }
  | { kind: 'identity'; id: string }
  | { kind: 'changes'; id: string; listing: ListingWithImages; note: string | null }
  | { kind: 'moveIn'; id: string; booking: TaskBooking; listingId: string }
  | { kind: 'confirm'; id: string; listing: ListingWithImages; daysLeft: number }
  | { kind: 'draft'; id: string; listing: ListingWithImages };

type TaskBooking = BookingRow & { renter: { id: string; full_name: string | null } | null };

/**
 * Everything waiting for the landlord, most pressing first: what expires, then
 * what keeps a listing off the feed, then upkeep.
 */
export function hostTasks(input: {
  userId: string;
  listings: ListingWithImages[];
  bookings: TaskBooking[];
  cases: Map<string, Pick<VerificationCaseRow, 'status' | 'decision_note'>>;
  /** False while the ID check is unknown, so it is not asked for by mistake. */
  needsIdentity: boolean;
  now: number;
  today: string;
}): HostTask[] {
  const { userId, listings, bookings, cases, now, today } = input;
  const mine = bookings.filter((b) => b.landlord_id === userId);
  const out: HostTask[] = [];

  const requests = mine
    .filter((b) => b.status === 'requested')
    .map((booking) => ({
      kind: 'request' as const,
      id: booking.id,
      booking,
      hoursLeft: Math.ceil(
        ((booking.expires_at ? Date.parse(booking.expires_at) : now + 72 * HOUR) - now) / HOUR,
      ),
    }))
    // Expired but not yet swept by the cron: the server would refuse it.
    .filter((t) => t.hoursLeft > 0)
    .sort((a, b) => a.hoursLeft - b.hoursLeft);
  out.push(...requests);

  // Only once there is something the ID is holding back.
  if (input.needsIdentity && listings.length > 0) out.push({ kind: 'identity', id: 'identity' });

  for (const listing of listings) {
    const review = cases.get(listing.id);
    if (listing.status === 'pending_review' && review?.status === 'changes_requested') {
      out.push({ kind: 'changes', id: listing.id, listing, note: review.decision_note });
    }
  }

  for (const booking of mine) {
    if (booking.status === 'confirmed' && booking.listing_id && booking.move_in_date <= today) {
      out.push({ kind: 'moveIn', id: booking.id, booking, listingId: booking.listing_id });
    }
  }

  const stale = listings
    .filter((l) => l.status === 'published')
    .map((listing) => ({
      kind: 'confirm' as const,
      id: listing.id,
      listing,
      daysLeft: Math.max(0, Math.ceil((pausesAt(listing) - now) / DAY)),
    }))
    .filter((t) => t.daysLeft <= 16)
    .sort((a, b) => a.daysLeft - b.daysLeft);
  out.push(...stale);

  for (const listing of listings) {
    if (listing.status === 'draft') out.push({ kind: 'draft', id: listing.id, listing });
  }
  return out;
}

export const BOOKING_BUCKETS = ['requests', 'upcoming', 'current', 'past'] as const;
export type BookingBucket = (typeof BOOKING_BUCKETS)[number];

/** Where a booking sits on the host's Bookings tab. */
export function bookingBucket(
  b: Pick<BookingRow, 'status' | 'move_in_date' | 'duration_months'>,
  today: string,
): BookingBucket {
  if (b.status === 'requested') return 'requests';
  if (b.status === 'accepted' || b.status === 'confirmed') return 'upcoming';
  if (b.status === 'completed' && today < stayEnds(b)) return 'current';
  return 'past';
}

/** The day a stay ends, YYYY-MM-DD. The 31st plus a month is clamped to its last day. */
export function stayEnds(b: Pick<BookingRow, 'move_in_date' | 'duration_months'>): string {
  const [y, m, d] = b.move_in_date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m + b.duration_months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + b.duration_months, Math.min(d, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/** The phone's own calendar date. toISOString would shift it to UTC. */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const SECTIONS = [
  'photos',
  'basics',
  'price',
  'terms',
  'description',
  'location',
  'booking',
] as const;
export type Section = (typeof SECTIONS)[number];

/** Sections a renter would find thin, in the order worth filling them. */
export function unfinishedSections(l: ListingWithImages): Section[] {
  const missing: Section[] = [];
  if (l.listing_images.length < 3) missing.push('photos');
  if (l.bedrooms === null) missing.push('basics');
  if (l.deposit_rwf === null || l.bathrooms === null || l.amenities.length === 0)
    missing.push('terms');
  if ((l.description ?? '').trim().length < 40) missing.push('description');
  if (!l.district || !l.sector) missing.push('location');
  return missing;
}

export type BuildingGroup<T> = { key: string; name: string | null; items: T[] };

/** Listings by building, buildings by name, and the unfiled ones last. */
export function groupByBuilding<T extends { id: string }>(
  listings: T[],
  buildings: { id: string; name: string }[],
  links: { listing_id: string; building_id: string }[],
): BuildingGroup<T>[] {
  const buildingOf = new Map(links.map((k) => [k.listing_id, k.building_id]));
  const known = new Set(buildings.map((b) => b.id));
  const groups: BuildingGroup<T>[] = [...buildings]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((b) => ({
      key: b.id,
      name: b.name,
      items: listings.filter((l) => buildingOf.get(l.id) === b.id),
    }))
    .filter((g) => g.items.length > 0);
  const loose = listings.filter((l) => !known.has(buildingOf.get(l.id) ?? ''));
  if (loose.length > 0) groups.push({ key: 'none', name: null, items: loose });
  return groups;
}
