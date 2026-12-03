import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BackHandler,
  Image as NativeImage,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import Animated, {
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BookingModeFields } from '@/components/booking-mode-fields';
import { PressScale } from '@/components/press';
import { EmptyState, LoadingState } from '@/components/states';
import { Stepper } from '@/components/stepper';
import { Text } from '@/components/text';
import { Button, Chip, TextField } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import { BOOKING_MODE_COPY } from '@/features/bookings/types';
import {
  MAX_IMAGES,
  captureImage,
  createDraftListing,
  nextImagePosition,
  pickImages,
  publishListing,
  saveListingLocation,
  uploadListingImages,
} from '@/features/listings/create';
import {
  EMPTY_DRAFT,
  POST_STEPS,
  clearDraft,
  firstProblem,
  loadDraft,
  priceOf,
  problemWith,
  saveDraft,
  termsOf,
  unsentImages,
  type PostDraft,
  type PostStep,
} from '@/features/listings/post-draft';
import { listingKeys } from '@/features/listings/queries';
import { ListingTermsFields } from '@/features/listings/terms-fields';
import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS } from '@/features/listings/types';
import { useMyRestriction } from '@/features/moderation/queries';
import { useMyIdentity } from '@/features/verification/queries';
import { Alert } from '@/lib/alert';
import { AMENITY_LABELS, knownAmenities } from '@/lib/amenities';
import { MAPS_AVAILABLE } from '@/lib/maps';
import { formatLocation, formatPrice } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { translate, useT } from '@/lib/i18n';
import { KIGALI_CENTER, KIGALI_DISTRICTS, sectorsFor } from '@/lib/locations';
import { supabase } from '@/lib/supabase';
import { colors, fontFamily, radius, spacing, type } from '@/theme';

const COPY: Record<PostStep, { title: string; help: string }> = {
  type: { title: 'What kind of place is it?', help: 'Choose the closest one.' },
  rooms: { title: 'How big is it?', help: 'Count only what this renter will have.' },
  photos: {
    title: 'Add your photos',
    help: 'The first photo is the cover. Daylight works best.',
  },
  price: { title: 'What is the monthly rent?', help: 'In Rwandan francs, without the deposit.' },
  lease: { title: 'What are the terms?', help: 'All optional. You can add them later.' },
  amenities: {
    title: 'What does it have?',
    help: 'Only what is really there. Renters filter on these.',
  },
  area: {
    title: 'Where is it?',
    help: 'Renters see the sector. Only you see the address until a booking is confirmed.',
  },
  pin: {
    title: 'Drop a pin',
    help: 'Tap the map where the property is. Only you see this pin; tenants see a circle about a kilometre across around it.',
  },
  words: { title: 'Describe it', help: 'Write it the way you would tell a friend.' },
  booking: { title: 'How should people book?', help: 'You can change this at any time.' },
  review: {
    title: 'Ready to send?',
    help: 'Hano Homes checks every listing before it goes live, so tenants know it is real.',
  },
};

const TYPE_ICONS = {
  studio: 'square-outline',
  apartment: 'business-outline',
  shared: 'people-outline',
  house: 'home-outline',
} as const;

export default function PostListingScreen() {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const restriction = useMyRestriction(userId);
  const router = useRouter();
  const [saved, setSaved] = useState<PostDraft | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void loadDraft(userId).then((d) => active && setSaved(d ?? EMPTY_DRAFT));
    return () => {
      active = false;
    };
  }, [userId]);

  if (!userId) return null;
  // The database would refuse the insert; saying so here beats letting someone
  // answer eleven questions and fail on the last one.
  if (restriction.data) {
    return (
      <EmptyState
        icon="alert-circle-outline"
        title="Your account is suspended"
        message="You cannot post a listing until this is lifted."
        actionLabel="How to appeal"
        onAction={() => router.push('/help/reporting')}
      />
    );
  }
  if (!saved) return <LoadingState />;
  return <GuidedPost userId={userId} initial={saved} />;
}

/** One question per screen. Every answer is saved on the phone as it is given. */
function GuidedPost({ userId, initial }: { userId: string; initial: PostDraft }) {
  const router = useRouter();
  const t = useT();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const identity = useMyIdentity(userId);
  const identityPending = identity.isSuccess && !identity.data.badge;

  const [d, setD] = useState(initial);
  const [forward, setForward] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  // Going to a step from the review screen comes straight back to it.
  const [fromReview, setFromReview] = useState(false);
  // Sent or discarded: nothing may be written after the draft is cleared.
  const finished = useRef(false);

  const step = d.step;
  const index = POST_STEPS.indexOf(step);
  const sending = progress !== null;
  // A photo already on the server is managed from the listing's own page.
  const isSent = (uri: string) => d.sent.includes(uri);

  useEffect(() => {
    if (!finished.current) void saveDraft(userId, d);
  }, [userId, d]);

  // Picked photos live in the phone's cache, which the system may empty
  // between visits. Drop what is gone now rather than fail on it at the end.
  useEffect(() => {
    let active = true;
    for (const img of initial.images) {
      if (initial.sent.includes(img.uri)) continue;
      NativeImage.getSize(img.uri, () => {}, () => {
        if (active) setD((c) => ({ ...c, images: c.images.filter((x) => x.uri !== img.uri) }));
      });
    }
    return () => {
      active = false;
    };
  }, [initial]);

  function set(patch: Partial<PostDraft>) {
    setProblem(null);
    setD((current) => ({ ...current, ...patch }));
  }

  function goTo(next: PostStep) {
    setForward(POST_STEPS.indexOf(next) > index);
    set({ step: next });
  }

  function next() {
    const found = problemWith(d, step);
    if (found) return setProblem(found);
    haptic('select');
    if (fromReview) {
      setFromReview(false);
      goTo('review');
    } else {
      goTo(POST_STEPS[index + 1]);
    }
  }

  function back() {
    if (fromReview) {
      setFromReview(false);
      goTo('review');
    } else if (index > 0) {
      goTo(POST_STEPS[index - 1]);
    }
  }

  // Android's back button goes to the previous question, not out of the flow.
  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sending) return true;
      if (index === 0) return false;
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, [index, sending]);

  async function saveAndExit() {
    if (await saveDraft(userId, d)) router.back();
    else
      Alert.alert('Not saved', 'Your phone could not save this draft. Leave anyway?', [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => router.back() },
      ]);
  }

  function startOver() {
    Alert.alert('Start over?', 'Everything you have filled in is removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start over',
        style: 'destructive',
        onPress: () => {
          setForward(false);
          setFromReview(false);
          setProblem(null);
          setD(EMPTY_DRAFT);
        },
      },
    ]);
  }

  /**
   * Submit for review.
   *
   * The row is created as a draft first so uploads have a listing id to file
   * under; it only moves to review once every image has landed. If something
   * fails part way, the id is kept: trying again updates that row and uploads
   * only the photos that did not arrive, instead of making a second listing.
   */
  async function send() {
    const missing = firstProblem(d);
    if (missing) {
      setFromReview(true);
      goTo(missing);
      return;
    }
    setProgress(t('Creating listing…'));
    try {
      const fields = {
        title: d.title.trim(),
        description: d.description.trim() || null,
        property_type: d.type!,
        bedrooms: d.bedrooms,
        furnished: d.furnished,
        district: d.district,
        sector: d.sector,
        price_rwf: priceOf(d),
        instant_book_enabled: d.instantBook,
        request_to_book_enabled: d.requestToBook,
        ...termsOf(d),
      };

      let listingId = d.listingId;
      let sent = d.sent;
      if (listingId) {
        const { data, error } = await supabase
          .from('listings')
          .update(fields)
          .eq('id', listingId)
          .eq('status', 'draft')
          .select('id');
        if (error) throw error;
        // Deleted, or already sent from its own page: start a new one.
        if (data.length === 0) {
          listingId = null;
          sent = [];
        }
        else
          await saveListingLocation(listingId, {
            address: d.address.trim() || null,
            latitude: d.pin?.latitude ?? null,
            longitude: d.pin?.longitude ?? null,
          });
      }
      if (!listingId) {
        const row = await createDraftListing({
          ownerId: userId,
          title: fields.title,
          description: fields.description,
          priceRwf: fields.price_rwf,
          propertyType: fields.property_type,
          bedrooms: d.bedrooms,
          furnished: d.furnished,
          district: d.district,
          sector: d.sector,
          address: d.address.trim() || null,
          latitude: d.pin?.latitude ?? null,
          longitude: d.pin?.longitude ?? null,
          terms: termsOf(d),
          instantBook: d.instantBook,
          requestToBook: d.requestToBook,
        });
        listingId = row.id;
      }
      const id = listingId;
      set({ listingId: id, sent });

      const waiting = unsentImages({ images: d.images, sent });
      await uploadListingImages(
        userId,
        id,
        waiting,
        (n) => {
          const arrived = [...sent, ...waiting.slice(0, n).map((i) => i.uri)];
          setD((c) => ({ ...c, sent: arrived }));
          setProgress(
            translate('Uploading photo {done} of {total}…', {
              done: arrived.length,
              total: d.images.length,
            }),
          );
        },
        await nextImagePosition(id),
      );

      setProgress(t('Submitting for review…'));
      await publishListing(id);

      finished.current = true;
      await clearDraft(userId);
      await queryClient.invalidateQueries({ queryKey: listingKeys.mine(userId) });
      void queryClient.invalidateQueries({ queryKey: ['verification'] });
      haptic('success');
      Alert.alert(
        'Submitted for review',
        identityPending
          ? 'Your listing goes live once Hano Homes has checked your ID and the property. Verify your ID from the hosting menu.'
          : 'Your listing goes live once Hano Homes has checked it. You can follow it in your listings.',
      );
      router.replace(`/manage/${id}`);
    } catch (e) {
      Alert.alert(
        'Could not submit',
        e instanceof Error ? e.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setProgress(null);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 44 : 0}
    >
      <Stack.Screen
        options={{
          title: t('Step {n} of {total}', { n: index + 1, total: POST_STEPS.length }),
          // Leaving by swipe mid-upload would strand it with nobody watching.
          gestureEnabled: !sending,
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              disabled={sending}
              onPress={() => void saveAndExit()}
            >
              <Text style={styles.headerLink}>Save and exit</Text>
            </Pressable>
          ),
        }}
      />
      <Progress value={(index + 1) / POST_STEPS.length} />

      <ScrollView
        // A new question starts at its top, not where the last one was left.
        key={step}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View
          entering={
            reduced ? undefined : (forward ? FadeInRight : FadeInLeft).duration(180).withInitialValues({
              opacity: 0,
              transform: [{ translateX: forward ? 24 : -24 }],
            })
          }
          style={styles.step}
        >
          <View style={styles.head}>
            <Text accessibilityRole="header" style={styles.title}>
              {COPY[step].title}
            </Text>
            <Text style={styles.help}>{COPY[step].help}</Text>
          </View>
          {renderStep()}
          {!!problem && (
            <Text accessibilityLiveRegion="assertive" style={styles.problem}>
              {problem}
            </Text>
          )}
          {!!progress && <Text style={styles.help}>{progress}</Text>}
        </Animated.View>
      </ScrollView>

      <View style={[styles.dock, { paddingBottom: insets.bottom + 12 }]}>
        {index > 0 && (
          <Button
            label="Back"
            variant="secondary"
            style={styles.backButton}
            disabled={sending}
            onPress={back}
          />
        )}
        <Button
          label={step === 'review' ? 'Submit for review' : fromReview ? 'Done' : 'Continue'}
          style={styles.fill}
          loading={sending}
          onPress={step === 'review' ? () => void send() : next}
        />
      </View>
    </KeyboardAvoidingView>
  );

  function renderStep(): ReactNode {
    switch (step) {
      case 'type':
        return (
          <View style={styles.choices}>
            {PROPERTY_TYPES.map((p) => (
              <PressScale
                key={p}
                accessibilityRole="radio"
                accessibilityState={{ selected: d.type === p }}
                onPress={() => {
                  haptic('select');
                  set({
                    type: p,
                    // A studio has no separate bedroom; anything else has one.
                    bedrooms: p === 'studio' ? 0 : Math.max(1, d.bedrooms),
                  });
                }}
                style={[styles.choice, d.type === p && styles.chosen]}
              >
                <Ionicons name={TYPE_ICONS[p]} size={28} color={colors.softBlack} />
                <Text style={styles.strong}>{PROPERTY_TYPE_LABELS[p]}</Text>
              </PressScale>
            ))}
          </View>
        );

      case 'rooms':
        return (
          <View style={styles.group}>
            <View>
              {d.type !== 'studio' && (
                <Stepper
                  label="Bedrooms"
                  value={d.bedrooms}
                  min={0}
                  max={20}
                  onChange={(bedrooms) => set({ bedrooms })}
                />
              )}
              <Stepper
                label="Bathrooms"
                value={d.bathrooms}
                min={1}
                max={10}
                onChange={(bathrooms) => set({ bathrooms })}
              />
            </View>
            <View style={styles.wrap}>
              <Chip
                label="Furnished"
                selected={d.furnished}
                onPress={() => set({ furnished: !d.furnished })}
              />
            </View>
            <ListingTermsFields
              part="size"
              terms={termsOf(d)}
              onChange={(terms) => set({ size_sqm: terms.size_sqm })}
              errors={{}}
            />
          </View>
        );

      case 'photos':
        return (
          <View style={styles.photos}>
            {d.images.map((img, i) => (
              <View key={img.uri} style={[styles.photo, i === 0 && styles.cover]}>
                <Image
                  source={{ uri: img.uri }}
                  style={styles.photoImage}
                  contentFit="cover"
                  transition={120}
                />
                {i === 0 ? (
                  <Text style={styles.coverLabel}>Cover</Text>
                ) : d.sent.length > 0 ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Make photo ${i + 1} the cover`}
                    style={styles.coverButton}
                    hitSlop={6}
                    onPress={() => {
                      haptic('select');
                      set({ images: [img, ...d.images.filter((x) => x.uri !== img.uri)] });
                    }}
                  >
                    <Text style={styles.coverButtonText}>Make cover</Text>
                  </Pressable>
                )}
                {!isSent(img.uri) && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove photo ${i + 1}`}
                  hitSlop={8}
                  style={styles.remove}
                  onPress={() => set({ images: d.images.filter((x) => x.uri !== img.uri) })}
                >
                  <Ionicons name="close" size={18} color={colors.softBlack} />
                </Pressable>
                )}
              </View>
            ))}
            {d.images.length < MAX_IMAGES && (
              <View style={styles.photoButtons}>
                <Button
                  label="Choose photos"
                  variant="secondary"
                  style={styles.fill}
                  onPress={() =>
                    void pickImages(MAX_IMAGES - d.images.length).then(
                      (picked) => picked.length > 0 && addImages(picked),
                    )
                  }
                />
                <Button
                  label="Camera"
                  variant="secondary"
                  style={styles.fill}
                  onPress={() => void captureImage().then((shot) => shot && addImages([shot]))}
                />
              </View>
            )}
          </View>
        );

      case 'price':
        return (
          <View style={styles.money}>
            <TextInput
              accessibilityLabel={t('Monthly rent (RWF)')}
              autoFocus
              keyboardType="number-pad"
              value={priceOf(d) ? new Intl.NumberFormat('en-US').format(priceOf(d)) : ''}
              onChangeText={(text) => set({ price: text.replace(/[^\d]/g, '').slice(0, 9) })}
              placeholder="0"
              placeholderTextColor={colors.gold}
              style={styles.moneyInput}
              maxFontSizeMultiplier={1.3}
            />
            <Text style={styles.moneyUnit}>RWF</Text>
          </View>
        );

      case 'lease':
      case 'amenities':
        return (
          <ListingTermsFields
            part={step}
            terms={termsOf(d)}
            onChange={({ deposit_rwf, min_rental_months, available_from, amenities }) =>
              set({ deposit_rwf, min_rental_months, available_from, amenities })
            }
            errors={{}}
          />
        );

      case 'area':
        return (
          <View style={styles.group}>
            <View style={styles.wrap}>
              {KIGALI_DISTRICTS.map((x) => (
                <Chip
                  key={x}
                  label={x}
                  selected={d.district === x}
                  // A sector from the previous district would be nonsense.
                  onPress={() => set({ district: x, sector: x === d.district ? d.sector : null })}
                />
              ))}
            </View>
            {!!d.district && (
              <View style={styles.group}>
                <Text style={styles.strong}>Sector</Text>
                <View style={styles.wrap}>
                  {sectorsFor(d.district).map((s) => (
                    <Chip
                      key={s}
                      label={s}
                      selected={d.sector === s}
                      onPress={() => set({ sector: d.sector === s ? null : s })}
                    />
                  ))}
                </View>
              </View>
            )}
            <TextField
              label="Address or landmark"
              value={d.address}
              onChangeText={(address) => set({ address })}
              placeholder="Near Kimironko market, KG 11 Ave"
              hint="Private. Tenants see the sector and an approximate area only."
            />
          </View>
        );

      case 'pin':
        return (
          <View style={styles.group}>
            {MAPS_AVAILABLE && (
              <MapView
                provider={PROVIDER_GOOGLE}
                style={styles.map}
                initialRegion={
                  d.pin ? { ...d.pin, latitudeDelta: 0.02, longitudeDelta: 0.02 } : KIGALI_CENTER
                }
                onPress={(e) => {
                  haptic('settle');
                  set({ pin: e.nativeEvent.coordinate });
                }}
              >
                {d.pin && <Marker coordinate={d.pin} />}
              </MapView>
            )}
            {d.pin && <Button label="Remove pin" variant="ghost" onPress={() => set({ pin: null })} />}
          </View>
        );

      case 'words':
        return (
          <View style={styles.group}>
            <TextField
              label="Title"
              value={d.title}
              onChangeText={(title) => set({ title })}
              placeholder="Bright 2-bedroom near Kimironko market"
              maxLength={120}
            />
            <TextField
              label="Description"
              value={d.description}
              onChangeText={(description) => set({ description })}
              placeholder="Water and electricity included, secure compound, 10 minutes from the bus stop…"
              multiline
              style={styles.textArea}
            />
          </View>
        );

      case 'booking':
        return (
          <BookingModeFields
            instantBook={d.instantBook}
            requestToBook={d.requestToBook}
            onChange={set}
          />
        );

      case 'review':
        return (
          <View>
            {d.images[0] && (
              <Image
                source={{ uri: d.images[0].uri }}
                style={styles.reviewImage}
                contentFit="cover"
              />
            )}
            {reviewRows().map((r) => (
              <Pressable
                key={r.step}
                accessibilityRole="button"
                accessibilityLabel={`${t(r.label)}, ${r.value}`}
                disabled={sending}
                onPress={() => {
                  setFromReview(true);
                  goTo(r.step);
                }}
                style={({ pressed }) => [styles.reviewRow, pressed && styles.pressed]}
              >
                <View style={styles.fill}>
                  <Text style={styles.strong}>{r.label}</Text>
                  <Text style={styles.help} numberOfLines={2}>
                    {r.value}
                  </Text>
                </View>
                <Text style={styles.edit}>Edit</Text>
              </Pressable>
            ))}
            {identityPending && (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/verify-identity')}
                style={styles.note}
              >
                <Ionicons name="shield-outline" size={20} color={colors.softBlack} />
                <Text style={styles.noteText}>
                  Your ID has not been checked yet, so this listing will wait for it. Verify your ID
                </Text>
              </Pressable>
            )}
            <Button label="Start over" variant="ghost" disabled={sending} onPress={startOver} />
          </View>
        );
    }
  }

  function addImages(added: PostDraft['images']) {
    setProblem(null);
    setD((c) => ({
      ...c,
      // Keyed by uri, so the same photo picked twice is one photo.
      images: [...c.images, ...added.filter((a) => !c.images.some((x) => x.uri === a.uri))].slice(
        0,
        MAX_IMAGES,
      ),
    }));
  }

  function reviewRows(): { step: PostStep; label: string; value: string }[] {
    const none = t('Not stated');
    return [
      { step: 'type', label: 'Property type', value: d.type ? t(PROPERTY_TYPE_LABELS[d.type]) : none },
      {
        step: 'rooms',
        label: 'Rooms',
        value: [
          d.type === 'studio' ? null : t(d.bedrooms === 1 ? '{n} bed' : '{n} beds', { n: d.bedrooms }),
          t(d.bathrooms === 1 ? '{n} bath' : '{n} baths', { n: d.bathrooms }),
          t(d.furnished ? 'Furnished' : 'Unfurnished'),
          d.size_sqm ? `${d.size_sqm} m²` : null,
        ]
          .filter(Boolean)
          .join(', '),
      },
      { step: 'photos', label: 'Photos', value: t('{n} of 8', { n: d.images.length }) },
      { step: 'price', label: 'Monthly rent', value: formatPrice(priceOf(d)) },
      {
        step: 'lease',
        label: 'Terms',
        value:
          [
            d.deposit_rwf !== null ? t('{price} deposit', { price: formatPrice(d.deposit_rwf) }) : null,
            d.min_rental_months !== null ? t('{n} months minimum', { n: d.min_rental_months }) : null,
          ]
            .filter(Boolean)
            .join(', ') || none,
      },
      {
        step: 'amenities',
        label: 'Amenities',
        value: knownAmenities(d.amenities).map((a) => t(AMENITY_LABELS[a])).join(', ') || none,
      },
      { step: 'area', label: 'Location', value: formatLocation(d.sector, d.district) },
      { step: 'pin', label: 'Pin on the map', value: t(d.pin ? 'Set. Only you see it.' : 'Not set') },
      { step: 'words', label: 'Title and description', value: d.title.trim() || none },
      {
        step: 'booking',
        label: 'How people book',
        value: [
          d.requestToBook ? t(BOOKING_MODE_COPY.request.label) : null,
          d.instantBook ? t(BOOKING_MODE_COPY.instant.label) : null,
        ]
          .filter(Boolean)
          .join(', '),
      },
    ];
  }
}

/** One bar that fills; scaled rather than resized, so it costs no layout. */
function Progress({ value }: { value: number }) {
  const fill = useAnimatedStyle(() => ({
    transform: [{ scaleX: withTiming(value, { duration: 220 }) }],
  }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.trackFill, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  headerLink: { ...type.label, color: colors.softBlack, textDecorationLine: 'underline' },
  track: { height: 4, backgroundColor: colors.border, overflow: 'hidden' },
  trackFill: { flex: 1, backgroundColor: colors.softBlack, transformOrigin: 'left center' },
  content: { padding: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  step: { gap: spacing.lg },
  head: { gap: spacing.sm },
  title: type.h1,
  help: type.meta,
  strong: type.bodyStrong,
  problem: { ...type.meta, color: colors.danger, fontFamily: fontFamily.medium },
  group: { gap: spacing.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  fill: { flex: 1 },
  choices: { gap: 10 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 72,
    paddingHorizontal: 20,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.lightGray,
  },
  chosen: { borderColor: colors.softBlack, backgroundColor: colors.white },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: {
    width: '48.5%',
    aspectRatio: 1.2,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.lightGray,
  },
  cover: { width: '100%', aspectRatio: 1.6 },
  photoImage: { flex: 1 },
  coverLabel: {
    ...type.label,
    position: 'absolute',
    left: 10,
    bottom: 10,
    color: colors.softBlack,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 15,
    overflow: 'hidden',
  },
  coverButton: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  coverButtonText: { ...type.caption, color: colors.softBlack },
  remove: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  photoButtons: { flexDirection: 'row', gap: spacing.sm, width: '100%' },
  money: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    borderBottomWidth: 2,
    borderBottomColor: colors.softBlack,
  },
  moneyInput: { ...type.hero, flex: 1, minWidth: 0, lineHeight: undefined, paddingVertical: spacing.sm },
  moneyUnit: { ...type.h2, color: colors.muted },
  map: { width: '100%', height: 360, borderRadius: radius.lg },
  textArea: { minHeight: 160, paddingTop: spacing.md, textAlignVertical: 'top' },
  reviewImage: {
    width: '100%',
    height: 200,
    borderRadius: 20,
    marginBottom: spacing.sm,
    backgroundColor: colors.lightGray,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 68,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.lightGray },
  edit: { ...type.label, color: colors.softBlack, textDecorationLine: 'underline' },
  note: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    marginVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.lightGray,
  },
  noteText: { ...type.meta, flex: 1, color: colors.softBlack },
  dock: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
  backButton: { width: 104, paddingHorizontal: spacing.sm },
});
