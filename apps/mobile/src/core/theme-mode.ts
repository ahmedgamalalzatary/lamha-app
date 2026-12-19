import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, type ImageStyle, Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { create } from 'zustand';
import { type Theme, themes } from './theme';

/** المظهر: light, dark, or the phone's own setting. Kept on the phone, not in the account. */
export type ThemeMode = 'light' | 'dark' | 'auto';
const MODES: readonly string[] = ['light', 'dark', 'auto'] satisfies ThemeMode[];
const DEFAULT_MODE: ThemeMode = 'light';
const THEME_KEY = 'tawsela.theme';

const phoneIsDark = () => Appearance.getColorScheme() === 'dark';
const useStore = create<{ mode: ThemeMode; phoneDark: boolean }>(() => ({ mode: DEFAULT_MODE, phoneDark: false }));
const themeOf = (s: { mode: ThemeMode; phoneDark: boolean }) => themes[s.mode === 'dark' || (s.mode === 'auto' && s.phoneDark) ? 'dark' : 'light'];

/** The chosen mode, for the المظهر tabs. */
export const useThemeMode = () => useStore((s) => s.mode);
/** The colours, shadows and looks now; a component that reads them redraws when the mode changes. */
export const useTheme = (): Theme => useStore(themeOf);
/** The theme now, outside a component. */
export const currentTheme = (): Theme => themeOf(useStore.getState());

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * `StyleSheet.create` for styles with colours: `const useStyles = createStyles(({ colors }) => ({ … }))`,
 * then `const styles = useStyles()` in the component. Each theme's styles are made once, when first needed.
 */
export function createStyles<T extends NamedStyles<T> | NamedStyles<unknown>>(make: (theme: Theme) => T & NamedStyles<unknown>): () => T {
  const made = new Map<Theme, T>();
  return function useStyles() {
    const theme = useTheme();
    let styles = made.get(theme);
    if (!styles) {
      styles = StyleSheet.create(make(theme) as never) as T;
      made.set(theme, styles);
    }
    return styles;
  };
}

let listening = false;

function apply(mode: ThemeMode) {
  // On iOS the phone's own parts in the app (keyboard, date picker, alerts) follow the mode too. After
  // 'auto' the phone's real setting is read again: until then Appearance gives back the forced one.
  // Never on Android: switching its night mode inside the app closed it, on opening and on dark → light
  // (build235, owner 2026-12-19); there they follow the phone's own setting.
  if (Platform.OS === 'ios') Appearance.setColorScheme?.(mode);
  if (!listening) {
    listening = true;
    Appearance.addChangeListener(() => useStore.setState({ phoneDark: phoneIsDark() }));
  }
  useStore.setState({ mode, phoneDark: phoneIsDark() });
}

export const themePreference = {
  current: () => useStore.getState().mode,
  /** Before the first screen, so the app never opens in one mode and jumps to the other. */
  async restore(): Promise<void> {
    const stored = await AsyncStorage.getItem(THEME_KEY).catch(() => null);
    apply(stored && MODES.includes(stored) ? (stored as ThemeMode) : DEFAULT_MODE);
  },
  /** Changes at once; false when the phone could not store it for the next start. */
  save(mode: ThemeMode): Promise<boolean> {
    apply(mode);
    return AsyncStorage.setItem(THEME_KEY, mode).then(
      () => true,
      () => false,
    );
  },
};
