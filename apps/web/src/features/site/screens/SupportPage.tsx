import type { SupportPhone } from '@tawsela/shared';
import { supportPhones } from '../api/phones';
import { H1, H1En, Half, H3, List, Mail, SiteShell } from '../components/SiteShell';

/**
 * wassal.team/support: the store listings' support link. The admin's numbers live, the email, and
 * where help is inside the app. Without the numbers (the API down) the email still shows.
 */
export async function SupportPage({ load = supportPhones }: { load?: () => Promise<SupportPhone[]> } = {}) {
  const phones = await load().catch(() => [] as SupportPhone[]);
  const numbers = phones.map((p) => (
    <span key={p.phone}>
      {p.label}:{' '}
      <a href={`tel:${p.phone}`} dir="ltr" className="text-tw-700 underline">
        {p.phone}
      </a>
    </span>
  ));

  return (
    <SiteShell>
      <Half lang="ar">
        <H1>الدعم والتواصل</H1>
        <p>محتاج مساعدة في طلب أو في حسابك؟ إحنا موجودين.</p>
        <H3>داخل التطبيق</H3>
        <List
          items={[
            'حسابي ← المساعدة: محادثة مباشرة مع فريق الدعم (تقدر تبعت صورة وتختار الطلب)، شكوى أو اقتراح، والأسئلة اللي بتتكرر.',
            'في صفحة الطلب: "في مشكلة؟" لو فيه حاجة ناقصة أو غلط.',
          ]}
        />
        <H3>تواصل معانا</H3>
        <List items={[<span key="mail">البريد الإلكتروني: <Mail /></span>, ...numbers]} />
        <p className="text-sm text-tw-ink-2">بنرد على البريد خلال يومين عمل.</p>
      </Half>
      <Half lang="en">
        <H1En>Support and contact</H1En>
        <p>Need help with an order or your account? We are here.</p>
        <H3>In the app</H3>
        <List
          items={[
            'Account → Help: live chat with our support team (you can send a photo and pick the order), a complaint or a suggestion, and common questions.',
            'On an order: "A problem?" for a missing or wrong item.',
          ]}
        />
        <H3>Contact us</H3>
        <List items={[<span key="mail">Email: <Mail /></span>, ...numbers]} />
        <p className="text-sm text-tw-ink-2">We answer emails within two working days.</p>
      </Half>
    </SiteShell>
  );
}
