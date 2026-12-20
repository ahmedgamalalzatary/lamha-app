import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SUPPORT_EMAIL } from '@/features/site/site';
import { DeleteAccountPage } from '@/features/site/screens/DeleteAccountPage';
import { PrivacyPage } from '@/features/site/screens/PrivacyPage';
import { SupportPage } from '@/features/site/screens/SupportPage';
import { TermsPage } from '@/features/site/screens/TermsPage';
import { resetDb, sql } from '../utils/db';

beforeEach(async () => {
  await resetDb();
});

const mailto = () => screen.getAllByRole('link', { name: SUPPORT_EMAIL }).map((a) => a.getAttribute('href'));

describe('the public pages on wassal.team (store review S2; real API)', () => {
  it('الدعم shows the admin’s numbers live as phone links, and the support email', async () => {
    await sql("INSERT INTO support_phones (label, phone, sort_order) VALUES ('هاتف 1', '01021846434', 0), ('واتساب', '01100000009', 1)");
    render(await SupportPage());
    expect(screen.getByRole('heading', { level: 1, name: 'الدعم والتواصل' })).toBeInTheDocument();
    // Each number in both halves, Arabic and English.
    const tel = (n: string) => screen.getAllByRole('link', { name: n }).map((a) => a.getAttribute('href'));
    expect(tel('01021846434')).toEqual(['tel:01021846434', 'tel:01021846434']);
    expect(tel('01100000009')).toEqual(['tel:01100000009', 'tel:01100000009']);
    expect(mailto()).toContain(`mailto:${SUPPORT_EMAIL}`);
    // The English half, for App Review.
    expect(screen.getByRole('heading', { name: 'Support and contact' })).toBeInTheDocument();
  });

  it('الدعم still gives the email when the numbers can’t be read', async () => {
    render(await SupportPage({ load: async () => Promise.reject(new Error('down')) }));
    expect(mailto()).toContain(`mailto:${SUPPORT_EMAIL}`);
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href')?.startsWith('tel:'))).toBe(false);
  });

  it('حذف الحساب explains the in-app path and the email request, in Arabic and English', () => {
    render(<DeleteAccountPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'حذف الحساب' })).toBeInTheDocument();
    expect(screen.getByText(/حسابي ← حذف الحساب/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Delete your account' })).toBeInTheDocument();
    expect(screen.getByText(/Account → Delete account/)).toBeInTheDocument();
    const request = screen.getAllByRole('link', { name: SUPPORT_EMAIL })[0]!.getAttribute('href')!;
    expect(request).toMatch(new RegExp(`^mailto:${SUPPORT_EMAIL}\\?subject=`));
  });

  it('the privacy policy and the terms name the app, the date and the contact, and link each other', () => {
    for (const [Page, ar, en] of [
      [PrivacyPage, 'سياسة الخصوصية', 'Privacy policy'],
      [TermsPage, 'الشروط والأحكام', 'Terms of use'],
    ] as const) {
      const { unmount } = render(<Page />);
      expect(screen.getByRole('heading', { level: 1, name: ar })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: en })).toBeInTheDocument();
      expect(mailto()).toContain(`mailto:${SUPPORT_EMAIL}`);
      const nav = screen.getByRole('navigation');
      expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/privacy', '/terms', '/support', '/delete-account']);
      unmount();
    }
  });

  it('the terms and the privacy policy say Wassal only delivers: licensed pharmacies sell and price the medicine (S5)', () => {
    for (const Page of [TermsPage, PrivacyPage]) {
      const { unmount } = render(<Page />);
      expect(screen.getByText(/وصّل مش بيبيع أدوية ولا بيصرفها/)).toBeInTheDocument();
      expect(screen.getByText(/Wassal does not sell or dispense medicine/)).toBeInTheDocument();
      unmount();
    }
  });

  it('the privacy policy says what deletion removes, how the driver is followed during a delivery, and who answers for the assistant', () => {
    render(<PrivacyPage />);
    // Live tracking runs with the screen locked and keeps only the last spot.
    expect(screen.getByText(/الشاشة مقفولة.*آخر مكان معروف بس/)).toBeInTheDocument();
    expect(screen.getByText(/in the background or with the screen locked.*only the last known position/)).toBeInTheDocument();
    expect(screen.queryByText(/never in the background|ولا مرة في الخلفية/)).not.toBeInTheDocument();
    // The AI company is named, in both halves.
    expect(screen.getAllByText(/Xiaomi MiMo/)).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: /delete-account|حذف الحساب|Delete account/ }).length).toBeGreaterThan(0);
  });
});
