import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Text } from '@/components/text';
import { useAuth } from '@/features/auth/context';
import { haptic } from '@/lib/haptics';
import { colors, fontFamily } from '@/theme';

/**
 * Which side of the app is showing: renting or hosting.
 *
 * Like the account mode it arranges the app and is never a permission: the
 * database does not know it. It lives on the phone, not the account, so
 * switching is instant and works offline.
 */
interface Side {
  hosting: boolean;
  /** False until the remembered side has been read, so the app opens on the right one. */
  sideReady: boolean;
  switchSide: (hosting: boolean) => void;
}

const SideContext = createContext<Side | null>(null);
const keyFor = (userId: string) => `side:${userId}`;
const EASE = Easing.bezier(0.77, 0, 0.175, 1);
const SWING_MS = 320;

export function SideProvider({ children }: { children: ReactNode }) {
  const { session, mode } = useAuth();
  const router = useRouter();
  const userId = session?.user.id ?? null;
  const [stored, setStored] = useState<{ userId: string; hosting: boolean | null } | null>(null);
  const [door, setDoor] = useState<boolean | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void AsyncStorage.getItem(keyFor(userId))
      .catch(() => null)
      .then((v) => {
        if (active) setStored({ userId, hosting: v === null ? null : v === 'host' });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const mine = stored?.userId === userId ? stored : null;
  // Until someone has switched, the app opens on what they said at setup.
  const hosting = !!mine && (mine.hosting ?? mode === 'host');

  const switchSide = useCallback((next: boolean) => setDoor((d) => d ?? next), []);

  const commit = useCallback(
    (next: boolean) => {
      if (!userId) return;
      setStored({ userId, hosting: next });
      AsyncStorage.setItem(keyFor(userId), next ? 'host' : 'rent').catch(() => {});
      if (router.canDismiss()) router.dismissAll();
      router.replace(next ? '/today' : '/');
    },
    [userId, router],
  );
  const opened = useCallback(() => setDoor(null), []);

  const value = useMemo<Side>(
    () => ({ hosting, sideReady: !userId || !!mine, switchSide }),
    [hosting, userId, mine, switchSide],
  );

  return (
    <SideContext.Provider value={value}>
      {children}
      {door !== null && <Door toHosting={door} onShut={commit} onOpened={opened} />}
    </SideContext.Provider>
  );
}

/**
 * The app's one big animation: a door shuts over one side and opens on the
 * other. The sides are swapped while it is shut, so nothing is seen changing.
 * Timers drive the steps, so an interrupted animation cannot trap the user.
 */
function Door({
  toHosting,
  onShut,
  onOpened,
}: {
  toHosting: boolean;
  onShut: (hosting: boolean) => void;
  onOpened: () => void;
}) {
  const reduced = useReducedMotion();
  const shut = useSharedValue(0);

  useEffect(() => {
    shut.set(withTiming(1, { duration: SWING_MS, easing: EASE }));
    const swap = setTimeout(() => {
      haptic('settle');
      onShut(toHosting);
    }, SWING_MS + 20);
    // The new side gets a moment to draw behind the shut door.
    const open = setTimeout(() => {
      shut.set(withTiming(0, { duration: SWING_MS, easing: EASE }));
    }, SWING_MS + 180);
    const done = setTimeout(onOpened, SWING_MS * 2 + 200);
    return () => [swap, open, done].forEach(clearTimeout);
    // Mounted once per swing. Restarting the timers because a callback changed
    // identity mid-swing would shut the door again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() =>
    reduced
      ? { opacity: shut.get() }
      : { transform: [{ perspective: 1400 }, { rotateY: `${(shut.get() - 1) * 96}deg` }] },
  );
  const ink = toHosting ? colors.white : colors.softBlack;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.leaf,
          { backgroundColor: toHosting ? colors.softBlack : colors.lightGray },
          style,
        ]}
      >
        <View style={[styles.knob, { backgroundColor: ink }]} />
        <Text style={[styles.word, { color: ink }]}>{toHosting ? 'Hosting' : 'Renting'}</Text>
      </Animated.View>
    </View>
  );
}

export function useSide(): Side {
  const ctx = useContext(SideContext);
  if (!ctx) throw new Error('useSide must be used inside <SideProvider>.');
  return ctx;
}

const styles = StyleSheet.create({
  leaf: {
    flex: 1,
    transformOrigin: 'left center',
    justifyContent: 'flex-end',
    padding: 28,
    paddingBottom: 56,
  },
  knob: { position: 'absolute', right: 26, top: '50%', width: 16, height: 16, borderRadius: 8 },
  word: { fontFamily: fontFamily.bold, fontSize: 44, lineHeight: 50, letterSpacing: -1.8 },
});
