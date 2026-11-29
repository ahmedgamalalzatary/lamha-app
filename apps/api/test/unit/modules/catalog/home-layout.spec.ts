import { arrangeHome } from '../../../../src/modules/catalog/home-layout.js';

describe('arrangeHome (H2: the admin\'s home order)', () => {
  const present = ['points', 'tiles', 'carousel', 'invite', 'offers', 'section:1', 'section:2', 'rail:5'];

  it('with nothing saved, gives every block shown in the app\'s first order', () => {
    expect(arrangeHome([], present)).toEqual(present.map((key) => ({ key, visible: true })));
  });

  it('keeps the saved order and switches', () => {
    const saved = [
      { key: 'section:2', visible: true },
      { key: 'rail:5', visible: false },
      { key: 'tiles', visible: true },
      { key: 'section:1', visible: true },
      { key: 'carousel', visible: true },
      { key: 'points', visible: false },
      { key: 'invite', visible: true },
      { key: 'offers', visible: true },
    ];
    expect(arrangeHome(saved, present)).toEqual(saved);
  });

  it('adds blocks made since the save at the bottom, shown, in their own order', () => {
    const saved = [
      { key: 'tiles', visible: true },
      { key: 'section:1', visible: false },
    ];
    expect(arrangeHome(saved, ['tiles', 'section:1', 'section:2', 'rail:5']).map((b) => [b.key, b.visible])).toEqual([
      ['tiles', true],
      ['section:1', false],
      ['section:2', true],
      ['rail:5', true],
    ]);
  });

  it('adds a block that starts hidden (H5: the stores list, the cart bar) switched off', () => {
    const saved = [{ key: 'tiles', visible: true }];
    expect(arrangeHome(saved, ['tiles', 'stores', 'cartbar'], new Set(['stores', 'cartbar']))).toEqual([
      { key: 'tiles', visible: true },
      { key: 'stores', visible: false },
      { key: 'cartbar', visible: false },
    ]);
    // Once saved, its switch is the admin's.
    expect(arrangeHome([{ key: 'stores', visible: true }], ['stores'], new Set(['stores']))).toEqual([{ key: 'stores', visible: true }]);
  });

  it("keeps each saved block's zones; a new block has none, so it is for every zone (H6)", () => {
    expect(arrangeHome([{ key: 'tiles', visible: true, zoneIds: [2, 3] }], ['tiles', 'offers'])).toEqual([
      { key: 'tiles', visible: true, zoneIds: [2, 3] },
      { key: 'offers', visible: true },
    ]);
  });

  it('drops saved blocks that no longer exist', () => {
    const saved = [
      { key: 'section:9', visible: true },
      { key: 'tiles', visible: false },
    ];
    expect(arrangeHome(saved, ['tiles'])).toEqual([{ key: 'tiles', visible: false }]);
  });
});
