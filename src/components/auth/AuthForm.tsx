import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAuth } from '@src/contexts/AuthContext';

export function AuthForm() {
  const { signIn, signUp } = useAuth();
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
    <View style={styles.card}>
      <Text style={styles.heading}>
        {isRegistering ? 'Crie sua conta' : 'Entre para continuar'}
      </Text>
      <Text style={styles.subtitle}>
        {isRegistering
          ? 'Organize seus campeonatos em um só lugar.'
          : 'Acesse seus campeonatos e acompanhe os resultados.'}
      </Text>

      {isRegistering && (
        <TextInput
          autoCapitalize="words"
          onChangeText={setName}
          placeholder="Seu nome"
          placeholderTextColor="#8293A0"
          style={styles.input}
          value={name}
        />
      )}
      <TextInput
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        onChangeText={setEmail}
        placeholder="E-mail"
        placeholderTextColor="#8293A0"
        style={styles.input}
        value={email}
      />
      <TextInput
        autoCapitalize="none"
        autoComplete={isRegistering ? 'new-password' : 'password'}
        onChangeText={setPassword}
        onSubmitEditing={() => void submit()}
        placeholder="Senha"
        placeholderTextColor="#8293A0"
        secureTextEntry
        style={styles.input}
        value={password}
      />

      {error && <Text style={styles.error}>{error}</Text>}
      {notice && <Text style={styles.notice}>{notice}</Text>}

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void submit()}
        style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
        {busy ? (
          <ActivityIndicator color="#071A2B" />
        ) : (
          <Text style={styles.primaryButtonText}>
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
        <Text style={styles.switchText}>
          {isRegistering ? 'Já tem conta? Entrar' : 'Ainda não tem conta? Cadastre-se'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#10283A',
    borderColor: '#1C3A4E',
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 32,
    maxWidth: 440,
    padding: 22,
    width: '100%',
  },
  heading: {
    color: '#F6F8F3',
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    color: '#B6C2CC',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 20,
    marginTop: 8,
  },
  input: {
    backgroundColor: '#071A2B',
    borderColor: '#294357',
    borderRadius: 10,
    borderWidth: 1,
    color: '#F6F8F3',
    fontSize: 16,
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  error: {
    color: '#FF8B8B',
    fontSize: 14,
    marginTop: 14,
  },
  notice: {
    color: '#A8D96C',
    fontSize: 14,
    marginTop: 14,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#A8D96C',
    borderRadius: 10,
    justifyContent: 'center',
    marginTop: 20,
    minHeight: 48,
  },
  primaryButtonText: {
    color: '#071A2B',
    fontSize: 16,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
  switchButton: {
    alignItems: 'center',
    paddingTop: 18,
  },
  switchText: {
    color: '#C6D9E5',
    fontSize: 14,
  },
});
