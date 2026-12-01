/**
 * Design tokens for Hano Homes.
 *
 * Palette and direction come from the Developer Framework doc: minimalist,
 * spacious, image-first, rounded corners, soft shadows, "clear pricing
 * emphasis". Those are fixed requirements, not open choices — this file decides
 * how they are executed, not whether.
 */
import { Platform, type TextStyle } from 'react-native';

export const colors = {
  /** Page and card background. */
  white: '#FFFFFF',
  /**
   * The one surface tint: input fills, chips, secondary buttons, icon tiles,
   * skeletons. A hair cooler and lighter than before, so a filled control sits
   * on the page instead of looking like a grey box on it.
   */
  lightGray: '#F0F0F0',
  /** Body copy and icons. */
  charcoal: '#2B2B2B',
  /** Headings, price emphasis, and the single solid button colour. */
  softBlack: '#000000',
  /** Was the accent; a mid grey while the app is black and white. */
  gold: '#BDBDBD',

  /** Derived, not in the source doc but needed for real UI. */
  /** Hairlines only. Shapes are separated by fill and space, not by boxes. */
  border: '#E6E6E6',
  muted: '#5C5C5C',
  danger: '#D92D20',
  /** Behind danger text: a destructive button or a failed state. */
  dangerTint: '#FEECEB',
  success: '#000000',
  /** Behind green verification text: a badge is a soft green fill, never an outline. */
  successTint: '#F0F0F0',
} as const;

/**
 * Black and white for now (owner, 2026-12-01). `gold`, `success` and
 * `successTint` keep their names and hold greys, so colour returns by editing
 * this block. Red stays for errors and destructive actions only.
 */

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

/**
 * Generous corners throughout. Small radii on large shapes are what make a
 * screen read as a form; these make it read as cards and controls.
 */
export const radius = {
  /** Icon tiles, thumbnails in dense rows. */
  sm: 10,
  /** Inputs, grid photos, inner cards. */
  md: 14,
  /** Buttons, cards, large photos. */
  lg: 18,
  pill: 999,
} as const;

/**
 * Font families.
 *
 * React Native does not synthesise weights for custom fonts — asking for
 * fontWeight '700' on it silently renders the regular face. Every weight is
 * therefore its own family, and `fontWeight` must not be used alongside these.
 */
export const fontFamily = {
  regular: 'SchibstedGrotesk_400Regular',
  medium: 'SchibstedGrotesk_500Medium',
  semibold: 'SchibstedGrotesk_600SemiBold',
  bold: 'SchibstedGrotesk_700Bold',
} as const;

/** Font assets to preload. Keys must match the fontFamily values above. */
export const fontAssets = {
  SchibstedGrotesk_400Regular: require('@expo-google-fonts/schibsted-grotesk/400Regular/SchibstedGrotesk_400Regular.ttf'),
  SchibstedGrotesk_500Medium: require('@expo-google-fonts/schibsted-grotesk/500Medium/SchibstedGrotesk_500Medium.ttf'),
  SchibstedGrotesk_600SemiBold: require('@expo-google-fonts/schibsted-grotesk/600SemiBold/SchibstedGrotesk_600SemiBold.ttf'),
  SchibstedGrotesk_700Bold: require('@expo-google-fonts/schibsted-grotesk/700Bold/SchibstedGrotesk_700Bold.ttf'),
};

export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 26,
  xxl: 34,
} as const;

/**
 * Composable text styles.
 *
 * The face's default tracking is loose at display sizes, which is what makes an
 * untuned screen read as a wireframe. Large text is tightened; small text
 * is opened slightly so 12px meta stays legible on a cheap panel in daylight.
 */
export const type = {
  /** The one line that fills the top of Today. */
  hero: {
    fontFamily: fontFamily.bold,
    fontSize: 44,
    lineHeight: 47,
    letterSpacing: -1.8,
    color: colors.softBlack,
  },
  /** Screen titles. */
  h1: {
    fontFamily: fontFamily.bold,
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: -0.9,
    color: colors.softBlack,
  },
  /** Section headings. */
  h2: {
    fontFamily: fontFamily.semibold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.35,
    color: colors.softBlack,
  },
  /** The hero number on a listing detail page. */
  priceHero: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.xxl,
    lineHeight: 40,
    // Tighter than the headings: long RWF figures (900,000) otherwise sprawl
    // and stop reading as a single value.
    letterSpacing: -1.2,
    color: colors.softBlack,
  },
  /** The price on a feed card — the field tenants actually scan for. */
  price: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.lg,
    lineHeight: 26,
    letterSpacing: -0.5,
    color: colors.softBlack,
  },
  body: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.md,
    lineHeight: 24,
    letterSpacing: -0.1,
    color: colors.charcoal,
  },
  bodyStrong: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize.md,
    lineHeight: 24,
    letterSpacing: -0.15,
    color: colors.softBlack,
  },
  /** Buttons, chips, field labels. */
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize.sm,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: colors.charcoal,
  },
  /** Secondary information under a title. */
  meta: {
    fontFamily: fontFamily.regular,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: 0,
    color: colors.muted,
  },
  caption: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.xs,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: colors.muted,
  },
} satisfies Record<string, TextStyle>;

/** Soft shadow. Cross-platform: iOS uses shadow*, Android uses elevation. */
export const shadow = Platform.select({
  // Wide and faint: a card lifts off the page without a visible edge. A tight
  // dark shadow is the single thing that most dates a screen.
  ios: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 18,
  },
  android: { elevation: 2 },
  default: {},
}) as object;
