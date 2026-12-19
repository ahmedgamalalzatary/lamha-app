import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Appearance, Platform, Pressable, Text } from 'react-native';
import { themes } from '@/core/theme';
import { createStyles, currentTheme, themePreference, useTheme, useThemeMode } from '@/core/theme-mode';

/** The phone's own light/dark setting, as Appearance reports it. */
let phone: 'light' | 'dark' = 'light';
const listeners = new Set<(p: { colorScheme: 'light' | 'dark' }) => void>();
const turnPhone = (scheme: 'light' | 'dark') => {
  phone = scheme;
  listeners.forEach((l) => l({ colorScheme: scheme }));
};

beforeEach(async () => {
  phone = 'light';
  jest.spyOn(Appearance, 'getColorScheme').mockImplementation(() => phone);
  jest.spyOn(Appearance, 'addChangeListener').mockImplementation((l) => {
    listeners.add(l as never);
    return { remove: () => listeners.delete(l as never) } as never;
  });
  jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
  await AsyncStorage.clear();
  await themePreference.restore();
});

describe('the app theme', () => {
  it('is light for everyone until they choose, on a dark phone too', async () => {
    turnPhone('dark');
    await themePreference.restore();
    expect(themePreference.current()).toBe('light');
    expect(currentTheme()).toBe(themes.light);
  });

  it('keeps the choice for the next start', async () => {
    expect(await themePreference.save('dark')).toBe(true);
    expect(currentTheme()).toBe(themes.dark);
    expect(await AsyncStorage.getItem('tawsela.theme')).toBe('dark');
    await themePreference.restore();
    expect(themePreference.current()).toBe('dark');
  });

  it('follows the phone on automatic, while the app is open too', async () => {
    turnPhone('dark');
    await themePreference.save('auto');
    expect(currentTheme()).toBe(themes.dark);
    turnPhone('light');
    expect(currentTheme()).toBe(themes.light);
  });

  it('ignores the phone when light or dark was chosen', async () => {
    await themePreference.save('dark');
    turnPhone('light');
    expect(currentTheme()).toBe(themes.dark);
  });

  it('is light when what is stored is not a mode, or cannot be read', async () => {
    await AsyncStorage.setItem('tawsela.theme', 'purple');
    await themePreference.restore();
    expect(themePreference.current()).toBe('light');
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    await themePreference.restore();
    expect(themePreference.current()).toBe('light');
  });

  it('still changes when the choice cannot be stored, and says so', async () => {
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('full'));
    expect(await themePreference.save('dark')).toBe(false);
    expect(currentTheme()).toBe(themes.dark);
  });

  it("sets the phone's own parts to the mode on iOS, never Android's night mode (it closed the app)", async () => {
    const set = jest.mocked(Appearance.setColorScheme);
    jest.replaceProperty(Platform, 'OS', 'ios');
    await themePreference.save('dark');
    expect(set).toHaveBeenLastCalledWith('dark');
    set.mockClear();
    jest.replaceProperty(Platform, 'OS', 'android');
    await themePreference.save('light');
    await themePreference.restore();
    expect(set).not.toHaveBeenCalled();
    expect(currentTheme()).toBe(themes.light);
  });

  it('light and dark name the same colours, shadows and looks', () => {
    const names = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => [k, ...(v && typeof v === 'object' && !Array.isArray(v) ? names(v as object).map((n) => `${k}.${n}`) : [])]);
    expect(Object.keys(themes.dark.colors)).toEqual(Object.keys(themes.light.colors));
    expect(Object.keys(themes.dark.shadows)).toEqual(Object.keys(themes.light.shadows));
    expect(names(themes.dark.tones)).toEqual(names(themes.light.tones));
  });
});

describe('an open screen', () => {
  const useStyles = createStyles(({ colors }) => ({ box: { backgroundColor: colors.sheet } }));
  let opened = 0;
  let styles: ReturnType<typeof useStyles>;
  let theme: ReturnType<typeof useTheme>;
  function Screen() {
    const [count, setCount] = useState(0);
    useState(() => opened++);
    styles = useStyles();
    theme = useTheme();
    return (
      <Pressable accessibilityRole="button" onPress={() => setCount((c) => c + 1)}>
        <Text>{`${useThemeMode()} ${count}`}</Text>
      </Pressable>
    );
  }

  it('takes the new theme at once and keeps what the person was doing', async () => {
    await render(<Screen />);
    await fireEvent.press(screen.getByRole('button'));
    expect(screen.getByText('light 1')).toBeTruthy();
    const before = styles;
    await act(async () => void (await themePreference.save('dark')));
    expect(screen.getByText('dark 1')).toBeTruthy();
    expect(opened).toBe(1);
    expect(theme).toBe(themes.dark);
    expect(styles).not.toBe(before);
    await act(async () => void (await themePreference.save('light')));
    // Each theme's styles are made once.
    expect(styles).toBe(before);
  });
});
