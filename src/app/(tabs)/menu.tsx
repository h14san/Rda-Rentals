import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { MenuRow, MenuSection } from '@/components/menu-row';
import { SideSwitch } from '@/components/side-switch';
import { useAuth } from '@/features/auth/context';
import { hostPlacesOf } from '@/features/auth/mode';
import { useSide } from '@/features/host/side';
import { useUnreadNotificationCount } from '@/features/notifications/queries';
import { useMyIdentity } from '@/features/verification/queries';
import { CASE_STATUS_LABELS, PROFILE_BADGE_LABELS } from '@/features/verification/types';
import { useT } from '@/lib/i18n';
import { spacing } from '@/theme';

/** The hosting side's menu. Account settings are the same screens renting uses. */
export default function HostMenuTab() {
  const { session, isStaff } = useAuth();
  const userId = session?.user.id ?? '';
  const { switchSide } = useSide();
  const router = useRouter();
  const t = useT();
  const identity = useMyIdentity(userId);
  const unread = useUnreadNotificationCount(userId || null);

  if (!session) return null;
  const places = hostPlacesOf(session);
  const idCase = identity.data?.latestCase;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SideSwitch
        toHosting={false}
        detail={t('Look for a place to live')}
        onPress={() => switchSide(false)}
      />

      <MenuSection title="Hosting">
        <MenuRow
          icon="shield-checkmark-outline"
          label="Your ID"
          detail={
            identity.data?.badge
              ? t(PROFILE_BADGE_LABELS.identity_checked.label)
              : idCase
                ? t(CASE_STATUS_LABELS[idCase.status])
                : identity.isSuccess
                  ? t('Not checked yet')
                  : undefined
          }
          badge={identity.isSuccess && !identity.data.badge && idCase?.status !== 'submitted'}
          onPress={() => router.push('/verify-identity')}
        />
        <MenuRow
          icon="business-outline"
          label="Places"
          detail={places ? t(places === 'one' ? 'One place' : 'Several places') : undefined}
          onPress={() => router.push('/host-setup')}
        />
        <MenuRow
          icon="eye-outline"
          label="How renters see you"
          onPress={() => router.push(`/user/${userId}`)}
        />
      </MenuSection>

      <MenuSection title="Account">
        <MenuRow
          icon="person-outline"
          label="Edit profile"
          onPress={() => router.push('/edit-profile')}
        />
        <MenuRow
          icon="notifications-outline"
          label="Notifications"
          detail={unread > 0 ? t('{n} new', { n: unread }) : undefined}
          badge={unread > 0}
          onPress={() => router.push('/notifications')}
        />
        <MenuRow
          icon="flag-outline"
          label="Your reports"
          onPress={() => router.push('/my-reports')}
        />
        <MenuRow
          icon="help-buoy-outline"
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xxl },
});
