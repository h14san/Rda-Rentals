import { Ionicons } from '@expo/vector-icons';
import { Tabs, useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ColorValue, Pressable, StyleSheet, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/features/auth/context';
import { useMyBookings } from '@/features/bookings/queries';
import { useHostTasks } from '@/features/host/queries';
import { useSide } from '@/features/host/side';
import { useInboxRealtime, useUnreadCount } from '@/features/messaging/queries';
import {
  useNotificationsRealtime,
  useUnreadNotificationCount,
} from '@/features/notifications/queries';
import { usePush } from '@/features/notifications/use-push';
import { useT } from '@/lib/i18n';
import { colors, fontFamily, spacing, type } from '@/theme';

// Since React Native 0.88 the tab bar types its colour as any ColorValue,
// which includes numbers and null; Ionicons accepts neither. The tab bar
// always passes a string in practice, so anything else falls back to the
// icon's default rather than being cast through.
const iconColor = (c: ColorValue | null | undefined) =>
  typeof c === 'string' ? c : undefined;

export default function TabsLayout() {
  const { session, mode } = useAuth();
  const { hosting } = useSide();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const t = useT();
  const userId = session?.user.id ?? null;
  // The two sides have their own tabs. Hidden tabs are still routes, so a
  // notification can open any of them from either side.
  //   renting: Explore, Saved, Messages, Profile
  //   hosting: Today, Listings, Bookings, Messages, Menu
  const hidden = (show: boolean) => (show ? {} : { href: null });
  // Mounted here, above every tab, so the badge is live wherever the user is.
  useInboxRealtime(userId);
  const unread = useUnreadCount(userId, hosting ? 'hosting' : 'renting');
  const router = useRouter();
  useNotificationsRealtime(userId);
  usePush(userId);
  const unreadNotifications = useUnreadNotificationCount(userId);
  // A request waiting on the other side expires in 72 hours, so the way to it
  // shows from this one: on the Messages header, and on the switch.
  const bookings = useMyBookings(userId);
  const renterWaiting =
    bookings.data?.filter((b) => b.renter_id === userId && b.status === 'accepted').length ?? 0;
  const { tasks } = useHostTasks(userId);
  const hostWaiting = tasks?.length ?? 0;
  const requests = tasks?.filter((task) => task.kind === 'request').length ?? 0;
  const elsewhere = mode === 'guest' ? 0 : requests;

  const bar = hosting ? colors.softBlack : colors.white;
  const ink = hosting ? colors.white : colors.softBlack;
  const dot = { backgroundColor: ink, minWidth: 10, height: 10, borderRadius: 5 };

  return (
    <>
    {/* Only while the tabs are in front: pushed screens have a white header. */}
    <StatusBar style={hosting && focused ? 'light' : 'dark'} />
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: ink,
        tabBarInactiveTintColor: hosting ? '#A8A8A8' : colors.muted,
        tabBarStyle: {
          backgroundColor: bar,
          borderTopColor: hosting ? bar : colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
          // The default 49 clips the labels of this typeface.
          height: 60 + insets.bottom,
        },
        tabBarLabelStyle: { fontFamily: fontFamily.medium, fontSize: 11, lineHeight: 15 },
        tabBarItemStyle: { paddingTop: 4 },
        headerStyle: { backgroundColor: bar },
        headerTintColor: ink,
        headerTitleStyle: { ...type.h1, color: ink },
        // Tabs are peers: they change at once, without sliding.
        animation: 'none',
        // Tab screens are destinations, not steps: a large left-aligned title,
        // where pushed screens get a small centred one.
        headerTitleAlign: 'left',
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.white },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          ...hidden(!hosting),
          title: t('Explore'),
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'search' : 'search-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          ...hidden(!hosting),
          title: t('Saved'),
          headerTitle: t('Saved rentals'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'heart' : 'heart-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="today"
        options={{
          ...hidden(hosting),
          title: t('Today'),
          headerShown: false,
          tabBarBadge: hostWaiting > 0 ? '' : undefined,
          tabBarBadgeStyle: dot,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'today' : 'today-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="listings"
        options={{
          ...hidden(hosting),
          title: t('Listings'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="host-bookings"
        options={{
          ...hidden(hosting),
          title: t('Bookings'),
          tabBarBadge: requests > 0 ? requests : undefined,
          tabBarBadgeStyle: { backgroundColor: ink, color: bar },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'calendar' : 'calendar-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: t('Messages'),
          // The hosting side has a Bookings tab; renting reaches them here.
          headerRight: hosting ? undefined : () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                renterWaiting > 0 ? `Bookings, ${renterWaiting} waiting` : 'Bookings'
              }
              hitSlop={8}
              onPress={() => router.push('/bookings')}
              style={styles.headerButton}
            >
              <Ionicons name="calendar-outline" size={20} color={colors.softBlack} />
              {renterWaiting > 0 && <View style={styles.bellDot} />}
            </Pressable>
          ),
          tabBarBadge: unread > 0 ? unread : undefined,
          tabBarBadgeStyle: { backgroundColor: ink, color: bar },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'chatbubbles' : 'chatbubbles-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          ...hidden(!hosting),
          title: t('Profile'),
          headerTitle: t('Your profile'),
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                unreadNotifications > 0
                  ? `Notifications, ${unreadNotifications} unread`
                  : 'Notifications'
              }
              hitSlop={8}
              onPress={() => router.push('/notifications')}
              style={styles.headerButton}
            >
              <Ionicons name="notifications-outline" size={20} color={colors.softBlack} />
              {unreadNotifications > 0 && <View style={styles.bellDot} />}
            </Pressable>
          ),
          // The dot on the tab is what tells someone on another tab to look.
          tabBarBadge: unreadNotifications + elsewhere > 0 ? '' : undefined,
          tabBarBadgeStyle: dot,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="menu"
        options={{
          ...hidden(hosting),
          title: t('Menu'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'menu' : 'menu-outline'} color={iconColor(color)} size={24} />
          ),
        }}
      />
    </Tabs>
    </>
  );
}

const styles = StyleSheet.create({
  // Header actions are round filled tiles, the same family as the menu icons.
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lightGray,
    marginRight: spacing.md,
  },
  bellDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.softBlack,
    borderWidth: 2,
    borderColor: colors.white,
  },
});
