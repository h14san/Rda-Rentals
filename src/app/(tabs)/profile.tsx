import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { Alert } from '@/lib/alert';

import { MenuRow, MenuSection } from '@/components/menu-row';
import { Button } from '@/components/ui';
import { BadgePill } from '@/components/verification-badges';
import { SideSwitch } from '@/components/side-switch';
import { useAuth } from '@/features/auth/context';
import { hostPlacesOf } from '@/features/auth/mode';
import { useHostTasks } from '@/features/host/queries';
import { useSide } from '@/features/host/side';
import { useMyBookings } from '@/features/bookings/queries';
import { useMyListings } from '@/features/listings/queries';
import { useMyRestriction } from '@/features/moderation/queries';
import { useUnreadNotificationCount } from '@/features/notifications/queries';
import { useMyIdentity } from '@/features/verification/queries';
import { CASE_STATUS_LABELS, PROFILE_BADGE_LABELS } from '@/features/verification/types';
import { signOut } from '@/lib/auth';
import { unregisterPush } from '@/lib/push';
import { colors, fontFamily, radius, shadow, spacing, type } from '@/theme';
import { translate } from '@/lib/i18n';

export default function ProfileScreen() {
  const { session } = useAuth();
  // Null for a render after sign-out or session expiry: this tab is still
  // mounted when AuthGate's redirect to sign-in runs, since that is an effect.
  if (!session) return null;
  return <SignedInProfile userId={session.user.id} />;
}

/**
 * The profile tab: who you are, then a menu of places to go.
 *
 * It used to carry everything inline, including every listing with all of its
 * buttons. Each of those now has its own screen (edit profile, your listings),
 * and this page only says what is waiting behind each row.
 */
function SignedInProfile({ userId }: { userId: string }) {
  const router = useRouter();
  const { session, profile, isStaff, mode } = useAuth();
  const { hosting, switchSide } = useSide();
  const { tasks } = useHostTasks(userId);
  const identity = useMyIdentity(userId);
  const restriction = useMyRestriction(userId);
  const listings = useMyListings(userId);
  const bookings = useMyBookings(userId);
  const unreadNotifications = useUnreadNotificationCount(userId);

  const identityCase = identity.data?.latestCase ?? null;
  const name = profile?.full_name ?? 'Your profile';
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  const listingCount = listings.data?.length ?? 0;
  const waiting = tasks?.length ?? 0;
  const switchDetail =
    waiting === 0
      ? listingCount > 0
        ? translate('Your listings, bookings and messages')
        : translate('Rent out a place')
      : translate(waiting === 1 ? '{n} thing is waiting' : '{n} things are waiting', { n: waiting });

  // Acceptances waiting for this person to confirm. What waits for them as a
  // landlord is on the switch.
  const bookingsWaiting =
    bookings.data?.filter((b) => b.renter_id === userId && b.status === 'accepted').length ?? 0;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Edit your profile"
        onPress={() => router.push('/edit-profile')}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initial}</Text>
        </View>
        <View style={styles.cardText}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {identity.data?.badge ? (
            <BadgePill label={PROFILE_BADGE_LABELS.identity_checked.label} />
          ) : (
            <Text style={styles.meta}>Edit profile</Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Pressable>

      {/* Someone who has never said how many places they have is asked first. */}
      <SideSwitch
        toHosting={!hosting}
        detail={hosting ? translate('Look for a place to live') : switchDetail}
        onPress={() => {
          if (hosting) switchSide(false);
          else if (hostPlacesOf(session) || listingCount > 0) switchSide(true);
          else router.push('/host-setup');
        }}
      />

      {!!restriction.data && (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Your account is suspended</Text>
          <Text style={styles.noticeBody}>{restriction.data.note}</Text>
          <Text style={styles.noticeBody}>
            Your listings are hidden and you cannot post new ones until this is
            lifted.
          </Text>
          <Pressable accessibilityRole="link" onPress={() => router.push('/help/reporting')}>
            <Text style={[styles.noticeBody, styles.noticeLink]}>
              What this means and how to appeal
            </Text>
          </Pressable>
        </View>
      )}

      {/* Shown until the ID is checked, because nothing a landlord posts can
          go live before it (rule 9). */}
      {identity.isSuccess && !identity.data.badge && (mode !== 'guest' || !!identityCase) && (
        <View style={styles.prompt}>
          <Text style={styles.promptTitle}>
            {identityCase?.status === 'submitted'
              ? 'Your ID is being checked'
              : identityCase
                ? `ID ${CASE_STATUS_LABELS[identityCase.status].toLowerCase()}`
                : 'Renting out a place?'}
          </Text>
          <Text style={styles.meta}>
            {identityCase?.status === 'submitted'
              ? 'We will notify you. Your listings can go live once it is done.'
              : identityCase?.decision_note
                ? identityCase.decision_note
                : 'Verify your ID once, and your listings can be reviewed and go live.'}
          </Text>
          {identityCase?.status !== 'submitted' && (
            <Button
              label="Verify your ID"
              variant="secondary"
              onPress={() => router.push('/verify-identity')}
            />
          )}
        </View>
      )}

      <MenuSection title="Renting">
        <MenuRow
          icon="search-outline"
          label="Saved searches"
          onPress={() => router.push('/saved-searches')}
        />
        <MenuRow
          icon="calendar-outline"
          label="Bookings"
          detail={bookingsWaiting > 0 ? translate('{n} waiting for you', { n: bookingsWaiting }) : undefined}
          badge={bookingsWaiting > 0}
          onPress={() => router.push('/bookings')}
        />
      </MenuSection>

      <MenuSection title="Account">
        <MenuRow
          icon="notifications-outline"
          label="Notifications"
          detail={unreadNotifications > 0 ? `${unreadNotifications} new` : undefined}
          badge={unreadNotifications > 0}
          onPress={() => router.push('/notifications')}
        />
        <MenuRow
          icon="flag-outline"
          label="Your reports"
          onPress={() => router.push('/my-reports')}
        />
        <MenuRow
          icon="shield-checkmark-outline"
          label="Safety and help"
          onPress={() => router.push('/help')}
        />
        {isStaff && (
          <MenuRow
            icon="construct-outline"
            label="Staff console"
            onPress={() => router.push('/staff')}
          />
        )}
      </MenuSection>

      <MenuSection>
      <MenuRow
        icon="log-out-outline"
        label="Sign out"
        destructive
        onPress={() =>
          // Signing back in costs an emailed code and a wait, so this is worth
          // a confirmation even though it destroys nothing.
          Alert.alert('Sign out?', 'You will need a new code to sign back in.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Sign out',
              style: 'destructive',
              // Unregister first, while there is still a session to
              // authorise it; otherwise this phone keeps getting the
              // account's notifications after sign-out.
              onPress: () => void unregisterPush().then(signOut),
            },
          ])
        }
      />
      </MenuSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xxl },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg + 4,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softBlack,
  },
  avatarText: { fontFamily: fontFamily.bold, fontSize: 26, color: colors.white },
  cardText: { flex: 1, gap: spacing.xs },
  name: type.h2,
  meta: type.meta,

  notice: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.dangerTint,
  },
  noticeTitle: { ...type.bodyStrong, color: colors.danger },
  noticeBody: { ...type.meta, color: colors.charcoal },
  noticeLink: { textDecorationLine: 'underline' },

  prompt: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.lightGray,
  },
  promptTitle: type.bodyStrong,
});
