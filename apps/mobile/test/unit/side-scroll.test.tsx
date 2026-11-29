import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SideScroll } from '@/components/SideScroll';

// Arabic on a phone: the row's first item is at the far right of its content, and the scroll
// position counts from the left (phone check, 2026-11-29).
describe('SideScroll', () => {
  it('reports where a fling settles as a distance from the row start (the right edge in Arabic)', async () => {
    const onSettle = jest.fn();
    await render(
      <SideScroll testID="row" onSettle={onSettle}>
        <Text>first</Text>
      </SideScroll>,
    );
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 400, height: 100, x: 0, y: 0 } } });
    await fireEvent(row, 'contentSizeChange', 1600, 100);
    // Scrolled all the way left is the end of an Arabic row: 1200 from its start.
    await fireEvent(row, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
    expect(onSettle).toHaveBeenLastCalledWith(1200);
    // Scrolled all the way right is its start.
    await fireEvent(row, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 1200, y: 0 } } });
    expect(onSettle).toHaveBeenLastCalledWith(0);
  });

  it('reports where a slow drag stops, when no fling follows it', async () => {
    const onSettle = jest.fn();
    const onScrollEndDrag = jest.fn();
    await render(
      <SideScroll testID="row" onSettle={onSettle} onScrollEndDrag={onScrollEndDrag}>
        <Text>first</Text>
      </SideScroll>,
    );
    const row = screen.getByTestId('row');
    await fireEvent(row, 'layout', { nativeEvent: { layout: { width: 400, height: 100, x: 0, y: 0 } } });
    await fireEvent(row, 'contentSizeChange', 1600, 100);
    await fireEvent(row, 'scrollEndDrag', { nativeEvent: { contentOffset: { x: 800, y: 0 } } });
    expect(onSettle).toHaveBeenLastCalledWith(400);
    expect(onScrollEndDrag).toHaveBeenCalledTimes(1);
  });
});
