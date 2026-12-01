import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { BookingCard } from '@/components/booking-card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button, Chip } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import { useMyBookings } from '@/features/bookings/queries';
import { BOOKING_BUCKETS, bookingBucket, localToday, type BookingBucket } from '@/features/host/tasks';
import { useInbox } from '@/features/messaging/queries';
import { useT } from '@/lib/i18n';
import { colors, spacing } from '@/theme';

const LABELS: Record<BookingBucket, string> = {
  requests: 'Requests',
  upcoming: 'Upcoming',
  current: 'Current',
  past: 'Past',
};

const EMPTY: Record<BookingBucket, { title: string; message: string }> = {
  requests: {
    title: 'No requests yet',
    message: 'When someone asks to book one of your listings, you answer it here.',
  },
  upcoming: {
    title: 'Nobody is moving in yet',
    message: 'Requests you accept and confirmed bookings wait here until move-in.',
  },
  current: {
    title: 'No current renters',
    message: 'Renters appear here once you mark them as moved in.',
  },
  past: { title: 'Nothing here yet', message: 'Finished and declined bookings are kept here.' },
};

/** Every booking on the landlord's places, by where it has got to. */
export default function HostBookingsTab() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const router = useRouter();
  const t = useT();
  const bookings = useMyBookings(userId);
  const inbox = useInbox(userId);
  const [chosen, setChosen] = useState<BookingBucket>('requests');

  if (!userId) return null;
  if (bookings.isPending) return <LoadingState label="Loading your bookings…" />;
  if (bookings.isError)
    return <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />;

  const today = localToday();
  const mine = bookings.data.filter((b) => b.landlord_id === userId);
  const inBucket = (k: BookingBucket) => mine.filter((b) => bookingBucket(b, today) === k);
  const conversationFor = (listingId: string | null, renterId: string) =>
    inbox.data?.find((c) => c.listing_id === listingId && c.renter_id === renterId)?.id;

  return (
    <View style={styles.screen}>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {BOOKING_BUCKETS.map((k) => {
            const n = inBucket(k).length;
            return (
              <Chip
                key={k}
                label={n > 0 ? `${t(LABELS[k])} ${n}` : LABELS[k]}
                selected={chosen === k}
                onPress={() => setChosen(k)}
              />
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        // A fresh list per bucket starts at its own top.
        key={chosen}
        data={inBucket(chosen)}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={bookings.isRefetching}
            onRefresh={() => void bookings.refetch()}
          />
        }
        ListEmptyComponent={<EmptyState icon="calendar-outline" {...EMPTY[chosen]} />}
        renderItem={({ item }) => {
          const conversation = conversationFor(item.listing_id, item.renter_id);
          return (
            <View style={styles.item}>
              <BookingCard booking={item} userId={userId} />
              <View style={styles.links}>
                {!!conversation && (
                  <Button
                    label="Message"
                    variant="ghost"
                    style={styles.flex}
                    onPress={() => router.push(`/conversation/${conversation}`)}
                  />
                )}
                {!!item.listing_id && (
                  <Button
                    label="Open listing"
                    variant="ghost"
                    style={styles.flex}
                    onPress={() => router.push(`/manage/${item.listing_id}`)}
                  />
                )}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 12 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, flexGrow: 1 },
  item: { gap: spacing.xs, marginBottom: spacing.md },
  links: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
