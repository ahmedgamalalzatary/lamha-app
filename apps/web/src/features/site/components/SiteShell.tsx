import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SITE_PAGES, SUPPORT_EMAIL } from '../site';

/** The public pages' frame: the logo, the four pages, the page itself, and the contact line. */
export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-tw-surface">
      <header className="border-b border-tw-line bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <Image src="/mark.png" alt="" width={36} height={36} />
            <span className="text-lg font-bold">وصّل · Wassal</span>
          </div>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {SITE_PAGES.map((p) => (
              <Link key={p.href} href={p.href} className="text-tw-700 hover:underline">
                {p.ar} · {p.en}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-10 px-5 py-8">{children}</main>
      <footer className="border-t border-tw-line bg-white">
        <p className="mx-auto max-w-3xl px-5 py-4 text-sm text-tw-ink-2">
          وصّل · Wassal —{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-tw-700 hover:underline">
            {SUPPORT_EMAIL}
          </a>
        </p>
      </footer>
    </div>
  );
}

/** One language's half of a page: Arabic right to left, English left to right. */
export function Half({ lang, children }: { lang: 'ar' | 'en'; children: ReactNode }) {
  return (
    <article lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="flex flex-col gap-4 rounded-2xl bg-white p-6 leading-7 shadow-sm">
      {children}
    </article>
  );
}

export function H1({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-bold">{children}</h1>;
}

/** The English half's title: a heading of its own, so App Review finds it. */
export function H1En({ children }: { children: ReactNode }) {
  return <h2 className="text-2xl font-bold">{children}</h2>;
}

export function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-2 text-lg font-semibold">{children}</h3>;
}

export function Mail({ subject }: { subject?: string }) {
  const href = `mailto:${SUPPORT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
  return (
    <a href={href} className="text-tw-700 underline">
      {SUPPORT_EMAIL}
    </a>
  );
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1 ps-6">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
