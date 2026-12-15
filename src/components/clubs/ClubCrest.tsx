import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { useAppTheme } from '@src/contexts/ThemeContext';
import { getClubCrestUrl } from '@src/repositories/clubRepository';

export function ClubCrest({
  name,
  path,
  size = 48,
}: {
  name: string;
  path: string | null;
  size?: number;
}) {
  const { theme } = useAppTheme();
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const publicUrl = path ? getClubCrestUrl(path) : null;
  const showImage = publicUrl !== null && path !== failedPath;
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();

  return (
    <View
      accessibilityLabel={`Escudo do ${name}`}
      style={[
        styles.frame,
        {
          height: size,
          width: size,
          borderRadius: size * 0.24,
          backgroundColor: theme.accentSoft,
          borderColor: theme.border,
        },
      ]}>
      {showImage ? (
        <Image
          accessibilityLabel={`Escudo do ${name}`}
          onError={() => setFailedPath(path)}
          resizeMode="contain"
          source={{ uri: publicUrl }}
          style={{ height: size - 8, width: size - 8, borderRadius: size * 0.15 }}
        />
      ) : (
        <View style={styles.fallback}>
          <SymbolView
            fallback={<Text style={{ color: theme.accent }}>◇</Text>}
            name={{ ios: 'shield.fill', android: 'shield', web: 'shield' }}
            size={size * 0.86}
            tintColor={theme.accent}
          />
          <Text
            style={[
              styles.initials,
              { color: theme.accentText, fontSize: Math.max(9, size * 0.2) },
            ]}>
            {initials}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    borderWidth: 1,
    flexShrink: 0,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fallback: {
    alignItems: 'center',
    height: '100%',
    justifyContent: 'center',
    width: '100%',
  },
  initials: {
    position: 'absolute',
    fontWeight: '800',
  },
});
