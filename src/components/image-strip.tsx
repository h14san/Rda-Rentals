import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { imageUrl } from '@/lib/supabase';
import { colors } from '@/theme';

/**
 * A card's photos, swiped without leaving the feed. Only the cover loads until
 * someone starts swiping: most cards are scrolled past, and their other photos
 * would be mobile data spent on nothing.
 */
export function ImageStrip({ paths, onPress }: { paths: string[]; onPress: () => void }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);

  return (
    <View style={styles.frame} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => setStarted(true)}
        onMomentumScrollEnd={(e) =>
          width > 0 && setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
        }
      >
        {paths.map((path, i) => (
          <Pressable key={path} accessible={false} onPress={onPress} style={{ width, height: width * 0.8 }}>
            {(i === 0 || started) && (
              <Image
                source={{ uri: imageUrl(path) }}
                style={styles.image}
                contentFit="cover"
                transition={160}
              />
            )}
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.dots} pointerEvents="none">
        {paths.map((path, i) => (
          <View key={path} style={[styles.dot, i === index && styles.dotOn]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    aspectRatio: 5 / 4,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.lightGray,
  },
  image: { flex: 1 },
  dots: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.6)' },
  dotOn: { width: 16, backgroundColor: colors.white },
});
