import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@src/contexts/ThemeContext';
import { getSupabaseClient } from '@src/services/supabase/client';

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
  const publicUrl = path
    ? getSupabaseClient().storage.from('club-crests').getPublicUrl(path).data.publicUrl
    : null;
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
          borderRadius: size / 2,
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
          style={{ height: size - 8, width: size - 8 }}
        />
      ) : (
        <Text
          style={[
            styles.initials,
            { color: theme.accent, fontSize: Math.max(12, size * 0.28) },
          ]}>
          {initials}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    backgroundColor: '#1A3A46',
    borderColor: '#355263',
    borderWidth: 1,
    flexShrink: 0,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    color: '#A8D96C',
    fontWeight: '800',
  },
});
