import { Redirect, useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorState, LoadingState } from '@/components/states';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/context';
import { useRespondBooking } from '@/features/bookings/queries';
import { useHostTasks } from '@/features/host/queries';
import { useSide } from '@/features/host/side';
import { bookingBucket, localToday, stayEnds, type HostTask } from '@/features/host/tasks';
import { useConfirmAvailability, useSetListingStatus } from '@/features/listings/queries';
import { formatShortDate } from '@/features/listings/types';
import { useMyRestriction } from '@/features/moderation/queries';
import { Alert } from '@/lib/alert';
import { haptic } from '@/lib/haptics';
import { useLanguage, useT, translate } from '@/lib/i18n';
import { colors, fontFamily, radius, spacing, type } from '@/theme';

export default function TodayTab() {
  const { session } = useAuth();
  const { hosting } = useSide();
  if (!session) return null;
  // Only reached on the renting side by an old link.
  if (!hosting) return <Redirect href="/" />;
  return <Today userId={session.user.id} />;
}

/**
 * The host's first screen: what is waiting, and the button that deals with it.
 * A landlord with nothing waiting should be able to close the app again.
 */
function Today({ userId }: { userId: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const t = useT();
  const language = useLanguage();
  const reduced = useReducedMotion();
  const { tasks, bookings, error, refreshing, refresh } = useHostTasks(userId);
  const restriction = useMyRestriction(userId);
  const respond = useRespondBooking();
  const confirm = useConfirmAvailability(userId);
  const setStatus = useSetListingStatus(userId);

  const failed = (e: Error) => Alert.alert('That did not work', e.message);
  const ok = () => haptic('success');
  const todayIso = localToday();
  const date = new Intl.DateTimeFormat(language === 'fr' ? 'fr' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const title = !tasks
    ? ''
    : tasks.length === 0
      ? t('Nothing needs you today')
      : tasks.length === 1
        ? t('One thing needs you')
        : t('{n} things need you', { n: tasks.length });

  const comingUp = bookings
    .filter((b) => b.landlord_id === userId && b.listing_id)
    .flatMap((b) => {
      const bucket = bookingBucket(b, todayIso);
      const name = b.renter?.full_name ?? t('Your renter');
      if (b.status === 'confirmed' && b.move_in_date > todayIso)
        return [{ id: b.id, on: b.move_in_date, text: t('{name} moves in, {place}', { name, place: b.listing_title }) }];
      if (bucket === 'current')
        return [{ id: b.id, on: stayEnds(b), text: t('{name}’s stay ends, {place}', { name, place: b.listing_title }) }];
      return [];
    })
    .sort((a, b) => a.on.localeCompare(b.on))
    .slice(0, 5);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.white}
            progressViewOffset={insets.top}
          />
        }
        contentContainerStyle={styles.content}
      >
        {/* Black far above the top edge, so pulling down never shows white. */}
        <View style={styles.overscroll} />
        <View style={[styles.head, { paddingTop: insets.top + spacing.lg }]}>
          <Text style={styles.date}>{date}</Text>
          <Text accessibilityRole="header" style={styles.hero}>
            {title}
          </Text>
        </View>

        <View style={styles.body}>
          {!!restriction.data && (
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>Your account is suspended</Text>
              <Text style={styles.noticeBody}>{restriction.data.note}</Text>
              <Button label="How to appeal" variant="ghost" onPress={() => router.push('/help/reporting')} />
            </View>
          )}

          {!tasks ? (
            error ? (
              <ErrorState error={error} onRetry={refresh} />
            ) : (
              <LoadingState label="Checking what is waiting…" />
            )
          ) : tasks.length === 0 ? (
            <Text style={styles.calm}>
              New requests, reviews and reminders appear here. Pull down to check again.
            </Text>
          ) : (
            tasks.map((task) => (
              <Animated.View
                key={`${task.kind}-${task.id}`}
                exiting={reduced ? undefined : FadeOut.duration(160)}
                layout={reduced ? undefined : LinearTransition.duration(220)}
              >
                <TaskRow {...row(task)} />
              </Animated.View>
            ))
          )}

          {comingUp.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.h2}>Coming up</Text>
              {comingUp.map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  onPress={() => router.push('/host-bookings')}
                  style={({ pressed }) => [styles.line, pressed && styles.pressed]}
                >
                  <Text style={styles.lineText} numberOfLines={2}>
                    {c.text}
                  </Text>
                  <Text style={styles.lineDate}>{formatShortDate(c.on)}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );

  function row(task: HostTask): TaskRowProps {
    switch (task.kind) {
      case 'request': {
        const b = task.booking;
        const name = b.renter?.full_name ?? translate('A renter');
        return {
          title: translate('{name} wants to book', { name }),
          detail: translate('{place}, from {date}, {n} months', {
            place: b.listing_title,
            date: formatShortDate(b.move_in_date),
            n: b.duration_months,
          }),
          due: translate('{n} h left', { n: task.hoursLeft }),
          action: 'Accept',
          loading: respond.isPending && respond.variables?.bookingId === task.id,
          run: () =>
            Alert.alert(
              'Accept this request?',
              'Your listing leaves the feed while the renter confirms. Once they confirm, they see the exact address and you can exchange contact details.',
              [
                { text: 'Back', style: 'cancel' },
                {
                  text: 'Accept',
                  onPress: () =>
                    respond.mutate(
                      { bookingId: task.id, accept: true },
                      { onError: failed, onSuccess: ok },
                    ),
                },
              ],
            ),
          second: 'See request',
          runSecond: () => router.push('/host-bookings'),
        };
      }
      case 'identity':
        return {
          title: translate('Verify your ID'),
          detail: translate('Your listings can go live once a person has checked it.'),
          action: 'Verify your ID',
          run: () => router.push('/verify-identity'),
        };
      case 'changes':
        return {
          title: translate('{place} needs a change', { place: task.listing.title }),
          detail: task.note ?? translate('The reviewer asked for changes.'),
          due: translate('Review'),
          action: 'Fix it',
          run: () => router.push(`/manage/${task.id}`),
        };
      case 'moveIn':
        return {
          title: translate('Has {name} moved in?', {
            name: task.booking.renter?.full_name ?? translate('your renter'),
          }),
          detail: task.booking.listing_title,
          action: 'Yes, moved in',
          loading: setStatus.isPending && setStatus.variables?.id === task.listingId,
          run: () =>
            setStatus.mutate(
              { id: task.listingId, status: 'rented' },
              { onError: failed, onSuccess: () => { ok(); refresh(); } },
            ),
          second: 'See booking',
          runSecond: () => router.push('/host-bookings'),
        };
      case 'confirm':
        return {
          title: translate('Is {place} still available?', { place: task.listing.title }),
          detail: translate('Confirm it, or it pauses by itself.'),
          due: translate(task.daysLeft === 1 ? '{n} day' : '{n} days', { n: task.daysLeft }),
          action: 'Still available',
          loading: confirm.isPending && confirm.variables === task.id,
          run: () => confirm.mutate(task.id, { onError: failed, onSuccess: ok }),
          second: 'Open listing',
          runSecond: () => router.push(`/manage/${task.id}`),
        };
      case 'draft':
        return {
          title: translate('Finish {place}', { place: task.listing.title }),
          detail: translate('It is a draft, so nobody else can see it.'),
          action: 'Continue',
          run: () => router.push(`/manage/${task.id}`),
        };
    }
  }
}

type TaskRowProps = {
  title: string;
  detail: string;
  due?: string;
  action: string;
  loading?: boolean;
  run: () => void;
  second?: string;
  runSecond?: () => void;
};

function TaskRow({ title, detail, due, action, loading, run, second, runSecond }: TaskRowProps) {
  return (
    <View style={styles.task}>
      <View style={styles.taskTop}>
        <View style={styles.taskText}>
          <Text style={styles.taskTitle}>{title}</Text>
          <Text style={styles.taskDetail}>{detail}</Text>
        </View>
        {!!due && <Text style={styles.due}>{due}</Text>}
      </View>
      <View style={styles.actions}>
        <Button label={action} loading={loading} onPress={run} style={styles.action} />
        {!!second && !!runSecond && (
          <Button label={second} variant="secondary" onPress={runSecond} style={styles.action} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { flexGrow: 1 },
  overscroll: {
    position: 'absolute',
    top: -800,
    left: 0,
    right: 0,
    height: 800,
    backgroundColor: colors.softBlack,
  },
  head: {
    backgroundColor: colors.softBlack,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
    minHeight: 190,
    gap: 10,
  },
  date: { ...type.meta, color: '#B5B5B5' },
  hero: { ...type.hero, color: colors.white, maxWidth: 330 },
  body: { flexGrow: 1, paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  calm: { ...type.body, paddingVertical: spacing.lg, color: colors.muted },
  task: {
    gap: 14,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  taskTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  taskText: { flex: 1, gap: 2 },
  taskTitle: type.bodyStrong,
  taskDetail: type.meta,
  due: {
    ...type.caption,
    fontFamily: fontFamily.semibold,
    color: colors.softBlack,
    backgroundColor: colors.lightGray,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: 'hidden',
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1, minHeight: 48, paddingHorizontal: spacing.sm },
  section: { marginTop: spacing.lg },
  h2: { ...type.h2, marginBottom: spacing.xs },
  line: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.lightGray },
  lineText: { ...type.body, flex: 1 },
  lineDate: type.meta,
  notice: {
    gap: spacing.xs,
    padding: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.dangerTint,
  },
  noticeTitle: { ...type.bodyStrong, color: colors.danger },
  noticeBody: type.meta,
});
