import { act, render, screen } from '@testing-library/react-native';
import { Appearance } from 'react-native';
import { PullToRefresh } from '@/components/PullToRefresh';
import { themePreference } from '@/core/theme-mode';

// The test renderer's own refresh control drops its props; this one keeps them in the tree.
jest.mock('react-native/Libraries/Components/RefreshControl/RefreshControl', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return { __esModule: true, default: (props: object) => React.createElement('Refresh', props) };
});

beforeEach(() => {
  jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
});

describe('pull to refresh', () => {
  it('keeps its colours from dark to light: an emptied list closed the app on Android', async () => {
    await act(async () => void (await themePreference.save('dark')));
    await render(<PullToRefresh refreshing={false} onRefresh={() => undefined} />);
    const colours = () => (screen.toJSON() as { props: { colors?: unknown[] } } | null)?.props.colors ?? [];
    expect(colours()).toHaveLength(1);
    await act(async () => void (await themePreference.save('light')));
    expect(colours()).toHaveLength(1);
  });
});
