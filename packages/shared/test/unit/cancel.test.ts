import { describe, expect, it } from 'vitest';
import {
  ADMIN_CANCEL_REASONS,
  CANCEL_NOTE_LIMIT,
  CANCEL_PARTIES,
  CANCEL_PARTY_LABELS,
  cancelProblem,
  cancelReasonLabel,
  canAdminCancel,
  canCustomerCancel,
  CUSTOMER_CANCEL_REASONS,
  isLateCancel,
  STORE_REJECT_REASONS,
} from '../../src/cancel.js';

describe('who is responsible for a cancelled order (D1)', () => {
  it('names the four parties in Arabic', () => {
    expect(CANCEL_PARTIES.map((p) => CANCEL_PARTY_LABELS[p])).toEqual(['العميل', 'المورد', 'المندوب', 'التشغيل']);
  });
});

describe('the reason lists (D1)', () => {
  it('ends every list with "غير ذلك"', () => {
    for (const list of [CUSTOMER_CANCEL_REASONS, STORE_REJECT_REASONS, ADMIN_CANCEL_REASONS]) {
      expect(list.at(-1)).toBe('other');
      expect(cancelReasonLabel('other')).toBe('غير ذلك');
    }
  });

  it('words each reason in Arabic and English, the timeout and the declined price too', () => {
    expect(cancelReasonLabel('changed_mind')).toBe('غيرت رأيي');
    expect(cancelReasonLabel('changed_mind', 'en')).toBe('I changed my mind');
    expect(cancelReasonLabel('approval_expired')).toBe('انتهت مهلة الموافقة');
    expect(cancelReasonLabel('price_declined')).toBe('العميل رفض السعر');
    expect(cancelReasonLabel(null)).toBe('بدون سبب');
  });
});

describe('cancelProblem (D1)', () => {
  it('takes a reason from the list, and a note up to the limit', () => {
    expect(cancelProblem(CUSTOMER_CANCEL_REASONS, { reason: 'too_slow' })).toBeNull();
    expect(cancelProblem(CUSTOMER_CANCEL_REASONS, { reason: 'too_slow', note: 'x'.repeat(CANCEL_NOTE_LIMIT) })).toBeNull();
    expect(cancelProblem(CUSTOMER_CANCEL_REASONS, { reason: 'too_slow', note: 'x'.repeat(CANCEL_NOTE_LIMIT + 1) })).toBe('note');
  });

  it("refuses a reason from another list, and asks what it was for \"غير ذلك\"", () => {
    expect(cancelProblem(CUSTOMER_CANCEL_REASONS, { reason: 'item_unavailable' })).toBe('reason');
    expect(cancelProblem(STORE_REJECT_REASONS, { reason: 'approval_expired' })).toBe('reason');
    expect(cancelProblem(STORE_REJECT_REASONS, { reason: 'other' })).toBe('note');
    expect(cancelProblem(STORE_REJECT_REASONS, { reason: 'other', note: '   ' })).toBe('note');
    expect(cancelProblem(STORE_REJECT_REASONS, { reason: 'other', note: 'اتقفل بدري' })).toBeNull();
  });
});

describe('when an order may be cancelled (D1)', () => {
  it('lets the customer cancel only while it is under review', () => {
    expect(canCustomerCancel('pending_review')).toBe(true);
    for (const s of ['awaiting_approval', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'rejected', 'cancelled'] as const) expect(canCustomerCancel(s)).toBe(false);
  });

  it('lets the admin cancel any order not yet over', () => {
    for (const s of ['pending_review', 'awaiting_approval', 'preparing', 'ready', 'out_for_delivery'] as const) expect(canAdminCancel(s)).toBe(true);
    for (const s of ['delivered', 'rejected', 'cancelled'] as const) expect(canAdminCancel(s)).toBe(false);
  });

  it('calls a cancellation late from قيد التجهيز on', () => {
    expect(isLateCancel('pending_review')).toBe(false);
    expect(isLateCancel('awaiting_approval')).toBe(false);
    expect(isLateCancel('preparing')).toBe(true);
    expect(isLateCancel('ready')).toBe(true);
    expect(isLateCancel('out_for_delivery')).toBe(true);
  });
});
