import { describe, expect, it } from 'vitest';
import {
  NAME_TOKEN,
  OUTREACH_BODY_LIMIT,
  OUTREACH_LARGE,
  OUTREACH_MAX,
  OUTREACH_SKIP_LABELS,
  OUTREACH_TEXT_MAX,
  outreachProblem,
  outreachSkip,
  outreachText,
  REMINDER_TEXT,
} from '../../src/outreach.js';

const live = { deleted: false, disabled: false, offers: true, canPush: true, sentToday: false };

describe('outreachSkip (D13): why a picked customer is left out', () => {
  it('is deleted, then disabled, then no push, then already sent today; a live one with a phone gets it', () => {
    expect(outreachSkip(live)).toBeNull();
    expect(outreachSkip({ deleted: true, disabled: true, offers: false, canPush: false, sentToday: true })).toBe('deleted');
    expect(outreachSkip({ ...live, disabled: true, offers: false, canPush: false, sentToday: true })).toBe('disabled');
    // S8 c (Apple 4.5.4): only customers who turned on "العروض والخصومات" get a marketing push.
    expect(outreachSkip({ ...live, offers: false, canPush: false, sentToday: true })).toBe('no_offers');
    expect(outreachSkip({ ...live, canPush: false, sentToday: true })).toBe('no_push');
    expect(outreachSkip({ ...live, sentToday: true })).toBe('sent_today');
    expect(OUTREACH_SKIP_LABELS.no_push).toBe('مالوش إشعارات');
    expect(OUTREACH_SKIP_LABELS.sent_today).toBe('اتبعتله النهارده');
  });
});

describe('outreachText (D13): each customer\'s notice', () => {
  it('puts the first name in place of every {الاسم}, in the title and the text', () => {
    expect(outreachText({ title: `أهلاً ${NAME_TOKEN}`, body: `يا ${NAME_TOKEN} وحشتنا، ${NAME_TOKEN}!` }, { name: ' منى ', code: null })).toEqual({
      title: 'أهلاً منى',
      body: 'يا منى وحشتنا، منى!',
    });
  });

  it('says "عميلنا" for a customer with no name', () => {
    expect(outreachText({ title: 'عرض', body: `يا ${NAME_TOKEN}` }, { name: '  ', code: null }).body).toBe('يا عميلنا');
  });

  it("adds the coupon's code on its own line", () => {
    expect(outreachText({ title: 'عرض', body: 'خصم ليك' }, { name: 'منى', code: 'SAVE20' }).body).toBe('خصم ليك\nكود الخصم: SAVE20');
  });

  it('keeps a long name inside the notice, the code line whole', () => {
    const name = 'م'.repeat(100);
    const { body } = outreachText({ title: 'x', body: `${NAME_TOKEN} `.repeat(60).slice(0, OUTREACH_BODY_LIMIT) }, { name, code: 'SAVE20' });
    expect(body.length).toBe(OUTREACH_TEXT_MAX);
    expect(body.endsWith('\nكود الخصم: SAVE20')).toBe(true);
  });

  it('has a reminder text with the name', () => {
    expect(REMINDER_TEXT.body).toContain(NAME_TOKEN);
    expect(outreachProblem({ ...REMINDER_TEXT, recipients: 1 })).toBeNull();
  });
});

describe('outreachProblem (D13)', () => {
  const ok = { title: 'عرض', body: 'خصم ليك', recipients: 3 };
  it('needs a title, a text and someone to send to, each within its limit', () => {
    expect(outreachProblem(ok)).toBeNull();
    expect(outreachProblem({ ...ok, title: '  ' })).toBe('title');
    expect(outreachProblem({ ...ok, title: 'x'.repeat(81) })).toBe('title');
    expect(outreachProblem({ ...ok, body: '' })).toBe('body');
    expect(outreachProblem({ ...ok, body: 'x'.repeat(OUTREACH_BODY_LIMIT + 1) })).toBe('body');
    expect(outreachProblem({ ...ok, recipients: 0 })).toBe('recipients');
    expect(outreachProblem({ ...ok, recipients: OUTREACH_MAX + 1 })).toBe('recipients');
    expect(OUTREACH_LARGE).toBeLessThan(OUTREACH_MAX);
  });
});
