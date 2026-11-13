import { PropsWithChildren, ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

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
  return <Text style={[styles.status, error && styles.error]}>{children}</Text>;
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#071A2B',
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
    color: '#A8D96C',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.8,
  },
  pageTitle: {
    color: '#F6F8F3',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 16,
  },
  description: {
    color: '#B6C2CC',
    fontSize: 15,
    lineHeight: 23,
    marginTop: 8,
    maxWidth: 520,
  },
  accountRow: {
    alignItems: 'center',
    borderBottomColor: '#1C3A4E',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    paddingBottom: 14,
  },
  email: {
    color: '#B6C2CC',
    flex: 1,
    fontSize: 14,
    marginRight: 12,
  },
  signOut: {
    color: '#A8D96C',
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 22,
    padding: 20,
  },
  cardTitle: {
    color: '#F6F8F3',
    fontSize: 18,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: '#B6C2CC',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  status: {
    color: '#B6C2CC',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 16,
  },
  error: {
    color: '#FF8B8B',
  },
});

export const formStyles = StyleSheet.create({
  input: {
    backgroundColor: '#071A2B',
    borderColor: '#294357',
    borderRadius: 10,
    borderWidth: 1,
    color: '#F6F8F3',
    fontSize: 16,
    marginTop: 14,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#A8D96C',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: '#071A2B',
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
    color: '#F3B1A2',
    fontSize: 12,
  },
  subtleButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 10,
  },
  subtleText: {
    color: '#A8D96C',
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
    borderTopColor: '#294357',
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
    color: '#F6F8F3',
    fontSize: 15,
    fontWeight: '700',
  },
  rowMeta: {
    color: '#B6C2CC',
    fontSize: 12,
    marginTop: 4,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#1A3A46',
    borderColor: '#355263',
    borderRadius: 24,
    borderWidth: 1,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  avatarText: {
    color: '#A8D96C',
    fontSize: 15,
    fontWeight: '800',
  },
  selectedChip: {
    backgroundColor: '#A8D96C',
    borderColor: '#A8D96C',
  },
  chip: {
    borderColor: '#365265',
    borderRadius: 18,
    borderWidth: 1,
    marginRight: 8,
    marginTop: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    color: '#D5E0E6',
    fontSize: 13,
  },
  selectedChipText: {
    color: '#071A2B',
    fontWeight: '700',
  },
});
