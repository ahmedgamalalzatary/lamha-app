import { describe, expect, it } from 'vitest';
import { hasBannedWords } from '../../src/moderation.js';

describe('the word filter on reviews and store replies (store review S8 g)', () => {
  it('catches insults as whole words, in Arabic spellings and English, whatever the case or stretching', () => {
    expect(hasBannedWords('الأكل وحش والمحل ده عرص')).toBe(true);
    expect(hasBannedWords('يا شرموطه')).toBe(true);
    expect(hasBannedWords('كس امك')).toBe(true);
    expect(hasBannedWords('كسسسم المحل')).toBe(true);
    expect(hasBannedWords('This place is SHIT')).toBe(true);
    expect(hasBannedWords('f*ck this')).toBe(false);
    expect(hasBannedWords('fuuuck')).toBe(true);
  });

  it('leaves ordinary words alone, even when an insult hides inside them', () => {
    expect(hasBannedWords('الزبادي كان بايظ والكسكسي بارد')).toBe(false);
    expect(hasBannedWords('الأكل وصل بارد والمندوب اتأخر')).toBe(false);
    expect(hasBannedWords('Great shawarma, would order again')).toBe(false);
    expect(hasBannedWords('')).toBe(false);
  });
});
