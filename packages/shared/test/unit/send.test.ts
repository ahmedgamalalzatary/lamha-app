import { describe, expect, it } from 'vitest';
import { SEND_SIZES, SEND_WHATS, pairOf, sendPriceFor, sendProblem, sendSizeExtra, sendSizeLabel, sendTotal, sendWhatLabel } from '../../src/send.js';

const PRICES = [
  { zoneA: 1, zoneB: 1, price: 20 },
  { zoneA: 1, zoneB: 2, price: 35 },
];

describe('send anything (L7 #18)', () => {
  it('keeps one price per pair of zones, whichever way it goes', () => {
    expect(pairOf(2, 1)).toEqual({ zoneA: 1, zoneB: 2 });
    expect(pairOf(1, 2)).toEqual({ zoneA: 1, zoneB: 2 });
    expect(sendPriceFor(PRICES, 1, 2)).toBe(35);
    expect(sendPriceFor(PRICES, 2, 1)).toBe(35);
    expect(sendPriceFor(PRICES, 1, 1)).toBe(20);
    expect(sendPriceFor(PRICES, 2, 2)).toBeNull();
  });

  it('adds the size extra: small 0, medium 10, large 25', () => {
    expect(SEND_SIZES.map(sendSizeExtra)).toEqual([0, 10, 25]);
    expect(sendTotal(PRICES, 2, 1, 'large')).toBe(60);
    expect(sendTotal(PRICES, 1, 1, 'small')).toBe(20);
    expect(sendTotal(PRICES, 2, 2, 'small')).toBeNull();
  });

  it("names the five item types and three sizes in lamha's words", () => {
    expect(SEND_WHATS.map((w) => sendWhatLabel(w))).toEqual(['مستندات', 'أكل بيتي', 'مفاتيح', 'طرد', 'حاجة تانية']);
    expect(SEND_SIZES.map((s) => sendSizeLabel(s))).toEqual(['صغير', 'متوسط', 'كبير']);
    expect(sendWhatLabel('keys', 'en')).toBe('Keys');
  });

  it('needs both places written out, at least 3 letters each', () => {
    const ok = { from: { zoneId: 1, text: 'محل الخياطة' }, to: { zoneId: 2, text: 'شارع الجيش' } };
    expect(sendProblem(ok)).toBeNull();
    expect(sendProblem({ ...ok, from: { zoneId: 1, text: ' ab ' } })).toBe('from');
    expect(sendProblem({ ...ok, to: { zoneId: 2, text: '' } })).toBe('to');
  });
});
