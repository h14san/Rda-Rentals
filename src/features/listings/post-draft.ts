import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

import { EMPTY_TERMS, MAX_IMAGES } from '@/features/listings/create';
import { PROPERTY_TYPES } from '@/features/listings/types';

/**
 * A listing being written, kept on the phone until it is sent.
 *
 * On the phone and not as a server draft, because a row needs a title and a
 * price, which are not the first questions, and because saving must work with
 * no connection. Saved on every step, so a crash costs one answer at most.
 */
export const POST_STEPS = [
  'type',
  'rooms',
  'photos',
  'price',
  'lease',
  'amenities',
  'area',
  'pin',
  'words',
  'booking',
  'review',
] as const;
export type PostStep = (typeof POST_STEPS)[number];

const image = z.object({ uri: z.string(), width: z.number(), height: z.number() });

// Every field falls back on its own, so a draft from an older version of the
// app loses the field that changed rather than the whole listing.
const draftSchema = z.object({
  step: z.enum(POST_STEPS).catch('type'),
  type: z.enum(PROPERTY_TYPES).nullable().catch(null),
  bedrooms: z.number().int().min(0).max(20).catch(1),
  bathrooms: z.number().int().min(1).max(10).catch(1),
  furnished: z.boolean().catch(false),
  size_sqm: z.number().nullable().catch(null),
  images: z.array(image).max(MAX_IMAGES).catch([]),
  price: z.string().catch(''),
  deposit_rwf: z.number().nullable().catch(null),
  min_rental_months: z.number().nullable().catch(null),
  available_from: z.string().nullable().catch(null),
  amenities: z.array(z.string()).catch([]),
  district: z.string().nullable().catch(null),
  sector: z.string().nullable().catch(null),
  address: z.string().catch(''),
  pin: z.object({ latitude: z.number(), longitude: z.number() }).nullable().catch(null),
  title: z.string().catch(''),
  description: z.string().catch(''),
  instantBook: z.boolean().catch(false),
  requestToBook: z.boolean().catch(true),
  /** Set once sending has begun, so a retry continues instead of duplicating. */
  listingId: z.string().nullable().catch(null),
  /** Uris already on the server under listingId. A retry skips these. */
  sent: z.array(z.string()).catch([]),
});
export type PostDraft = z.infer<typeof draftSchema>;

export const EMPTY_DRAFT: PostDraft = draftSchema.parse({});

/** Null when there is nothing usable saved. */
export function parseDraft(json: string | null): PostDraft | null {
  if (!json) return null;
  try {
    return draftSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

export function priceOf(d: Pick<PostDraft, 'price'>): number {
  return Number.parseInt(d.price.replace(/[^\d]/g, ''), 10) || 0;
}

/** Why a step cannot be left yet, or null. Optional steps are never refused. */
export function problemWith(d: PostDraft, step: PostStep): string | null {
  switch (step) {
    case 'type':
      return d.type ? null : 'Choose a property type.';
    case 'rooms':
      return d.size_sqm !== null && (d.size_sqm < 5 || d.size_sqm > 5000)
        ? 'Enter a size between 5 and 5000 m².'
        : null;
    case 'photos':
      return d.images.length > 0 ? null : 'Add at least one photo before continuing.';
    case 'price':
      return priceOf(d) > 0 ? null : 'Enter the monthly rent in RWF.';
    case 'words':
      return d.title.trim().length >= 3 ? null : 'Give the listing a short title.';
    default:
      return null;
  }
}

/** The first step still stopping the listing from being sent. */
export function firstProblem(d: PostDraft): PostStep | null {
  return POST_STEPS.find((s) => problemWith(d, s) !== null) ?? null;
}

/** The photos a (re)try still has to upload, in order. */
export function unsentImages(d: Pick<PostDraft, 'images' | 'sent'>) {
  return d.images.filter((i) => !d.sent.includes(i.uri));
}

/** The terms as the listings table takes them. */
export function termsOf(d: PostDraft) {
  return {
    ...EMPTY_TERMS,
    bathrooms: d.bathrooms,
    size_sqm: d.size_sqm,
    deposit_rwf: d.deposit_rwf,
    min_rental_months: d.min_rental_months,
    available_from: d.available_from,
    amenities: d.amenities,
  };
}

const keyFor = (userId: string) => `post-draft:${userId}`;

export async function loadDraft(userId: string): Promise<PostDraft | null> {
  return parseDraft(await AsyncStorage.getItem(keyFor(userId)).catch(() => null));
}

/** Returns false when the phone would not save it, so the screen can say so. */
export async function saveDraft(userId: string, draft: PostDraft): Promise<boolean> {
  return AsyncStorage.setItem(keyFor(userId), JSON.stringify(draft)).then(
    () => true,
    () => false,
  );
}

export async function clearDraft(userId: string): Promise<void> {
  await AsyncStorage.removeItem(keyFor(userId)).catch(() => {});
}
