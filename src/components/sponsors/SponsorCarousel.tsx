import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { ThemePalette } from '@src/contexts/ThemeContext';
import { useSponsors } from '@src/hooks/useSponsors';
import { getSponsorImageUrl } from '@src/repositories/sponsorRepository';

export function SponsorCarousel({
  ownerId,
  theme,
}: {
  ownerId: string;
  theme: ThemePalette;
}) {
  const { sponsors, loading, error } = useSponsors(ownerId, true);
  const scrollView = useRef<ScrollViewInstance>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const activeIndex = sponsors.length > 0 ? currentIndex % sponsors.length : 0;

  useEffect(() => {
    if (sponsors.length < 2) {
      return;
    }

    const timer = setInterval(() => {
      setCurrentIndex((index) => (index + 1) % sponsors.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [sponsors.length]);

  useEffect(() => {
    if (pageWidth > 0) {
      scrollView.current?.scrollTo({ x: pageWidth * activeIndex, animated: true });
    }
  }, [activeIndex, pageWidth]);

  if (loading) {
    return (
      <View style={[styles.loadingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }
  if (error) {
    return (
      <View style={[styles.loadingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.errorText, { color: theme.danger }]}>
          Não foi possível carregar os patrocinadores.
        </Text>
      </View>
    );
  }
  if (sponsors.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View>
          <Text style={[styles.eyebrow, { color: theme.accent }]}>QUEM APOIA</Text>
          <Text style={[styles.title, { color: theme.text }]}>Nossos patrocinadores</Text>
        </View>
        {sponsors.length > 1 && (
          <Text style={[styles.counter, { color: theme.mutedText }]}>
            {activeIndex + 1}/{sponsors.length}
          </Text>
        )}
      </View>
      <View
        onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}
        style={[styles.carouselFrame, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ScrollView
          ref={scrollView}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) => {
            if (pageWidth > 0) {
              const nextIndex = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
              setCurrentIndex(Math.max(0, Math.min(nextIndex, sponsors.length - 1)));
            }
          }}>
          {sponsors.map((sponsor) => (
            <View
              key={sponsor.id}
              style={[styles.slide, { width: pageWidth > 0 ? pageWidth : '100%' }]}>
              <Image
                accessibilityLabel={`Patrocinador ${sponsor.name}`}
                source={{ uri: getSponsorImageUrl(sponsor.image_path) }}
                resizeMode="cover"
                style={styles.image}
              />
              <View style={[styles.imageShade, { backgroundColor: `${theme.background}BB` }]} />
              <View style={styles.caption}>
                <Text numberOfLines={1} style={[styles.sponsorName, { color: theme.text }]}>
                  {sponsor.name}
                </Text>
                {sponsor.description ? (
                  <Text numberOfLines={2} style={[styles.description, { color: theme.mutedText }]}>
                    {sponsor.description}
                  </Text>
                ) : null}
                {sponsors.length > 1 && (
                  <View style={styles.dots}>
                    {sponsors.map((item, index) => (
                      <View
                        key={item.id}
                        style={[
                          styles.dot,
                          {
                            backgroundColor:
                              index === activeIndex ? theme.accent : theme.mutedText,
                          },
                        ]}
                      />
                    ))}
                  </View>
                )}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 24,
  },
  heading: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  counter: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  carouselFrame: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  slide: {
    aspectRatio: 2.35,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  image: {
    height: '100%',
    position: 'absolute',
    width: '100%',
  },
  imageShade: {
    height: '100%',
    position: 'absolute',
    width: '100%',
  },
  caption: {
    padding: 16,
  },
  sponsorName: {
    fontSize: 17,
    fontWeight: '800',
  },
  description: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
    maxWidth: 440,
  },
  dots: {
    flexDirection: 'row',
    gap: 5,
    marginTop: 10,
  },
  dot: {
    borderRadius: 3,
    height: 5,
    width: 14,
  },
  loadingCard: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 24,
    minHeight: 92,
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 12,
    textAlign: 'center',
  },
});
