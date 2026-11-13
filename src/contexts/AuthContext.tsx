import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Session } from '@supabase/supabase-js';

import {
  getSupabaseClient,
  getSupabaseConfigurationError,
} from '@src/services/supabase/client';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const configurationError = getSupabaseConfigurationError();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configurationError === null);
  const [error, setError] = useState<string | null>(configurationError);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;
    const restoreTimeout = setTimeout(() => {
      if (active) {
        setError('A restauração da sessão demorou demais. Entre novamente para continuar.');
        setLoading(false);
      }
    }, 8000);

    void Promise.resolve()
      .then(async () => {
        if (!active) {
          return;
        }

      const supabase = getSupabaseClient();
      const authState = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (active) {
          clearTimeout(restoreTimeout);
          setSession(nextSession);
          setLoading(false);
          setError(null);
        }
      });
      subscription = authState.data.subscription;

        const { data, error: sessionError } = await supabase.auth.getSession();
        if (!active) {
          return;
        }

        clearTimeout(restoreTimeout);
        if (sessionError) {
          setError(sessionError.message);
        } else {
          setSession(data.session);
        }
        setLoading(false);
      })
      .catch((initializationError: unknown) => {
        if (active) {
          clearTimeout(restoreTimeout);
          setError(
            initializationError instanceof Error
              ? initializationError.message
              : 'Não foi possível iniciar a conexão com o Supabase.'
          );
          setLoading(false);
        }
      });

    return () => {
      active = false;
      clearTimeout(restoreTimeout);
      subscription?.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      throw signInError;
    }
  }, []);

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const { data, error: signUpError } = await getSupabaseClient().auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });

      if (signUpError) {
        throw signUpError;
      }

      return data.session !== null;
    },
    []
  );

  const signOut = useCallback(async () => {
    const { error: signOutError } = await getSupabaseClient().auth.signOut();
    if (signOutError) {
      throw signOutError;
    }
  }, []);

  const value = useMemo(
    () => ({ session, loading, error, signIn, signUp, signOut }),
    [session, loading, error, signIn, signUp, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return context;
}
