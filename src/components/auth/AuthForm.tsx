import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useFormStyles } from '@src/components/layout/AdminPage';
import { useAuth } from '@src/contexts/AuthContext';
import { useAppTheme } from '@src/contexts/ThemeContext';

export function AuthForm() {
  const { signIn, signUp } = useAuth();
  const { theme } = useAppTheme();
  const formStyles = useFormStyles();
  const [isRegistering, setIsRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setNotice(null);
    setBusy(true);

    try {
      if (isRegistering) {
        const signedIn = await signUp(name, email, password);
        if (!signedIn) {
          setNotice('Conta criada. Verifique seu e-mail para confirmar o cadastro.');
        }
      } else {
        await signIn(email, password);
      }
    } catch (authError) {
      setError(
        authError instanceof Error ? authError.message : 'Não foi possível autenticar.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.heading, { color: theme.text }]}>
        {isRegistering ? 'Crie sua conta' : 'Entre para continuar'}
      </Text>
      <Text style={[styles.subtitle, { color: theme.mutedText }]}>
        {isRegistering
          ? 'Organize seus campeonatos em um só lugar.'
          : 'Acesse seus campeonatos e acompanhe os resultados.'}
      </Text>

      {isRegistering && (
        <TextInput
          autoCapitalize="words"
          onChangeText={setName}
          placeholder="Seu nome"
          placeholderTextColor={theme.mutedText}
          style={[formStyles.input, styles.input]}
          value={name}
        />
      )}
      <TextInput
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        onChangeText={setEmail}
        placeholder="E-mail"
        placeholderTextColor={theme.mutedText}
        style={[formStyles.input, styles.input]}
        value={email}
      />
      <TextInput
        autoCapitalize="none"
        autoComplete={isRegistering ? 'new-password' : 'password'}
        onChangeText={setPassword}
        onSubmitEditing={() => void submit()}
        placeholder="Senha"
        placeholderTextColor={theme.mutedText}
        secureTextEntry
        style={[formStyles.input, styles.input]}
        value={password}
      />

      {error && <Text style={[styles.error, { color: theme.danger }]}>{error}</Text>}
      {notice && <Text style={[styles.notice, { color: theme.accent }]}>{notice}</Text>}

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void submit()}
        style={({ pressed }) => [formStyles.primaryButton, pressed && styles.pressed]}>
        {busy ? (
          <ActivityIndicator color={theme.accentText} />
        ) : (
          <Text style={formStyles.primaryButtonText}>
            {isRegistering ? 'Criar conta' : 'Entrar'}
          </Text>
        )}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setIsRegistering((current) => !current);
          setError(null);
          setNotice(null);
        }}
        style={styles.switchButton}>
        <Text style={[styles.switchText, { color: theme.accent }]}>
          {isRegistering ? 'Já tem conta? Entrar' : 'Ainda não tem conta? Cadastre-se'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 32,
    maxWidth: 440,
    padding: 22,
    width: '100%',
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 20,
    marginTop: 8,
  },
  input: {
    marginTop: 12,
  },
  error: {
    fontSize: 14,
    marginTop: 14,
  },
  notice: {
    fontSize: 14,
    marginTop: 14,
  },
  pressed: {
    opacity: 0.8,
  },
  switchButton: {
    alignItems: 'center',
    paddingTop: 18,
  },
  switchText: {
    fontSize: 14,
  },
});
