import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getErrorMessage } from '@src/utils/errors';

export type ThemeName = 'stadium' | 'ocean' | 'royal' | 'sunset';

export type ThemePalette = {
  name: ThemeName;
  label: string;
  background: string;
  surface: string;
  raisedSurface: string;
  border: string;
  text: string;
  mutedText: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  input: string;
  danger: string;
};

const themes: Record<ThemeName, ThemePalette> = {
  stadium: {
    name: 'stadium',
    label: 'Estádio',
    background: '#071A2B',
    surface: '#10283A',
    raisedSurface: '#17374A',
    border: '#294357',
    text: '#F6F8F3',
    mutedText: '#B6C2CC',
    accent: '#A8D96C',
    accentText: '#071A2B',
    accentSoft: '#1A3A46',
    input: '#071A2B',
    danger: '#F3B1A2',
  },
  ocean: {
    name: 'ocean',
    label: 'Oceano',
    background: '#061F2C',
    surface: '#0D3443',
    raisedSurface: '#12475A',
    border: '#1F5B6E',
    text: '#F0FAFC',
    mutedText: '#ADD1DB',
    accent: '#53D6C6',
    accentText: '#06242C',
    accentSoft: '#124852',
    input: '#082A39',
    danger: '#FFAD9F',
  },
  royal: {
    name: 'royal',
    label: 'Realeza',
    background: '#17152B',
    surface: '#24213F',
    raisedSurface: '#302C52',
    border: '#48436F',
    text: '#F6F2FF',
    mutedText: '#C6BFDE',
    accent: '#C2A3FF',
    accentText: '#20183A',
    accentSoft: '#373052',
    input: '#1C1A35',
    danger: '#FFAAA9',
  },
  sunset: {
    name: 'sunset',
    label: 'Pôr do sol',
    background: '#24191B',
    surface: '#392526',
    raisedSurface: '#4A3030',
    border: '#694340',
    text: '#FFF5EF',
    mutedText: '#E1C2B9',
    accent: '#FFB36B',
    accentText: '#3A2116',
    accentSoft: '#593B31',
    input: '#2D2021',
    danger: '#FF9A99',
  },
};

type ThemeContextValue = {
  theme: ThemePalette;
  selectTheme: (name: ThemeName) => Promise<void>;
  error: string | null;
  clearError: () => void;
};

const storageKey = 'central-dos-torneios.theme';
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const [themeName, setThemeName] = useState<ThemeName>('stadium');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey)
      .then((savedName) => {
        if (active && savedName && savedName in themes) {
          setThemeName(savedName as ThemeName);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(getErrorMessage(loadError, 'Não foi possível carregar o tema salvo.'));
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const selectTheme = useCallback(async (name: ThemeName) => {
    setError(null);
    setThemeName(name);
    try {
      await AsyncStorage.setItem(storageKey, name);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Não foi possível salvar o tema.'));
      throw saveError;
    }
  }, []);

  const value = useMemo(
    () => ({
      theme: themes[themeName],
      selectTheme,
      error,
      clearError: () => setError(null),
    }),
    [error, selectTheme, themeName]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useAppTheme deve ser usado dentro de ThemeProvider.');
  }
  return context;
}

export const availableThemes = Object.values(themes);
