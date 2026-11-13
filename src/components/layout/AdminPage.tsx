import { PropsWithChildren, ReactNode, useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@src/contexts/ThemeContext';

type AdminPageProps = PropsWithChildren<{
  title: string;
  description: string;
  email?: string;
  onSignOut?: () => void;
}>;

export function AdminPage({
  title,
  description,
  email,
  onSignOut,
  children,
}: AdminPageProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.brand}>CENTRAL DOS TORNEIOS</Text>
        <Text style={styles.pageTitle}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        {email && onSignOut && (
          <View style={styles.accountRow}>
            <Text numberOfLines={1} style={styles.email}>{email}</Text>
            <Pressable accessibilityRole="button" onPress={onSignOut}>
              <Text style={styles.signOut}>Sair</Text>
            </Pressable>
          </View>
        )}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function SectionCard({
  title,
  subtitle,
  children,
}: PropsWithChildren<{ title: string; subtitle?: string }>) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {subtitle && <Text style={styles.cardSubtitle}>{subtitle}</Text>}
      {children}
    </View>
  );
}

export function StatusMessage({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return <Text style={[styles.status, error && styles.error]}>{children}</Text>;
}

function createStyles(theme: ReturnType<typeof useAppTheme>['theme']) {
  return StyleSheet.create({
  safeArea: {
    backgroundColor: theme.background,
    flex: 1,
  },
  container: {
    alignSelf: 'center',
    maxWidth: 760,
    paddingBottom: 48,
    paddingHorizontal: 24,
    paddingTop: 28,
    width: '100%',
  },
  brand: {
    color: theme.accent,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.8,
  },
  pageTitle: {
    color: theme.text,
    fontSize: 30,
    fontWeight: '800',
    marginTop: 16,
  },
  description: {
    color: theme.mutedText,
    fontSize: 15,
    lineHeight: 23,
    marginTop: 8,
    maxWidth: 520,
  },
  accountRow: {
    alignItems: 'center',
    borderBottomColor: theme.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    paddingBottom: 14,
  },
  email: {
    color: theme.mutedText,
    flex: 1,
    fontSize: 14,
    marginRight: 12,
  },
  signOut: {
    color: theme.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 22,
    padding: 20,
  },
  cardTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: theme.mutedText,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  status: {
    color: theme.mutedText,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 16,
  },
  error: {
    color: theme.danger,
  },
  });
}

export function useFormStyles() {
  const { theme } = useAppTheme();
  return useMemo(() => StyleSheet.create({
  input: {
    backgroundColor: theme.input,
    borderColor: theme.border,
    borderRadius: 10,
    borderWidth: 1,
    color: theme.text,
    fontSize: 16,
    marginTop: 14,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: theme.accent,
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: theme.accentText,
    fontSize: 15,
    fontWeight: '700',
  },
  dangerButton: {
    alignItems: 'center',
    borderColor: '#81504B',
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 12,
  },
  dangerText: {
    color: theme.danger,
    fontSize: 12,
  },
  subtleButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 10,
  },
  subtleText: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
  disabled: {
    opacity: 0.55,
  },
  row: {
    alignItems: 'center',
    borderTopColor: theme.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
    paddingTop: 14,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
  },
  rowMeta: {
    color: theme.mutedText,
    fontSize: 12,
    marginTop: 4,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: theme.accentSoft,
    borderColor: theme.border,
    borderRadius: 24,
    borderWidth: 1,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  avatarText: {
    color: theme.accent,
    fontSize: 15,
    fontWeight: '800',
  },
  selectedChip: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  chip: {
    borderColor: theme.border,
    borderRadius: 18,
    borderWidth: 1,
    marginRight: 8,
    marginTop: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    color: theme.mutedText,
    fontSize: 13,
  },
  selectedChipText: {
    color: theme.accentText,
    fontWeight: '700',
  },
  }), [theme]);
}
