import { cashDue, formatMoney, type Locale, type PartnerOrderDetails } from '@tawsela/shared';
import * as Print from 'expo-print';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { isRTL, translate, type TranslationKey } from '@/core/i18n';
import { orderDate, orderTime } from './components/parts';

/** A print window is open. On Android it covers the app, which counts as leaving it: the ring goes on (useNewOrderRing). */
export const usePrinting = create<boolean>(() => false);

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Names and notes are the customer's own words: printed as they are, never read as HTML. */
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** Black on white and as wide as the paper, so a receipt roll and an A4 page both take it. */
const STYLE = `
@page { margin: 4mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #000; font-family: sans-serif; font-size: 15px; line-height: 1.45; }
h1 { margin: 0; font-size: 20px; text-align: center; }
h2 { margin: 2px 0 6px; font-size: 22px; text-align: center; }
p { margin: 2px 0; overflow-wrap: anywhere; }
section { border-top: 1px dashed #000; padding: 6px 0; }
.row { display: flex; justify-content: space-between; gap: 8px; }
.row span:last-child { white-space: nowrap; }
.item { break-inside: avoid; padding: 3px 0; }
.name { font-weight: bold; }
.note { font-weight: bold; border: 1px solid #000; padding: 4px; }
.total { font-size: 19px; font-weight: bold; }
.num { direction: ltr; unicode-bidi: isolate; }
`;

/** The order on paper: what the kitchen makes, where it goes and what is paid. The same bill as the order's screen. */
export function orderSheet(o: PartnerOrderDetails, store: string, locale: Locale): string {
  const t = (key: TranslationKey, params?: Record<string, string | number>) => esc(translate(key, locale, params));
  const money = (n: number) => esc(formatMoney(n, locale));
  const row = (label: string, value: string, className = '') => `<div class="row ${className}"><span>${label}</span><span>${value}</span></div>`;
  const off = (key: TranslationKey, n: number) => (n > 0 ? row(t(key), `-${money(n)}`) : '');
  const due = cashDue(o);

  const items = o.lines.map((l) => {
    const choices = [...l.options, ...(l.removedIngredients.length ? [translate('cart.without', locale, { ingredients: l.removedIngredients.join(translate('common.comma', locale)) })] : [])];
    return `<div class="item">${row(`<span class="name">${t('partner.line', { quantity: l.quantity, name: l.name })}</span>`, money(l.unitPrice * l.quantity))}${
      choices.length ? `<p>${esc(choices.join(' · '))}</p>` : ''
    }${l.note ? `<p>${t('cart.lineNote', { note: l.note })}</p>` : ''}</div>`;
  });
  const request = o.request ? `<p class="name">${t(`pharmacy.kind.${o.request.kind}`)}</p>${o.request.text ? `<p>${esc(o.request.text)}</p>` : ''}` : '';

  return `<!DOCTYPE html>
<html lang="${locale}" dir="${isRTL(locale) ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${STYLE}</style></head>
<body>
<h1>${esc(store)}</h1>
<h2>${t('partner.orderTitle', { code: o.code })}</h2>
<p class="num" style="text-align:center">${orderDate(o.createdAt)} ${orderTime(o.createdAt)}</p>
<section>
<p class="name">${esc(o.customer.name)}</p>
<p><span class="num">${esc(o.customer.phone)}</span></p>
${o.mode === 'delivery' ? `<p>${t('partner.deliverTo')}: ${esc(o.addressText ?? '')}</p>` : `<p class="name">${t('cart.pickup')}</p>`}
${row(t(o.mode === 'delivery' ? 'partner.deliveryTime' : 'partner.pickupTime'), o.scheduledFor ? `<span class="num">${orderTime(o.scheduledFor)}</span>` : t('partner.now'))}
</section>
${o.note.trim() ? `<section><p class="note">${t('partner.customerNote')}: ${esc(o.note)}</p></section>` : ''}
<section>${request}${items.join('')}</section>
<section>
${row(t('partner.itemsTotal'), money(o.itemsTotal))}
${o.mode === 'delivery' ? row(t('partner.deliveryFee'), money(o.deliveryFee)) : ''}
${off('checkout.couponDiscount', o.couponDiscount)}
${off('wallet.paid', o.walletPaid - o.invitePaid)}
${off('wallet.invitePaid', o.invitePaid)}
${off('points.paid', o.pointsPaid)}
</section>
<section>
${row(t('partner.total'), money(due), 'total')}
<p>${t(due === 0 ? 'wallet.paidInFull' : 'checkout.cash')}</p>
</section>
</body>
</html>`;
}

/** How long Android may take to put its print window over the app. */
const OPENS_MS = 3_000;

/** Android answers as its print window opens, not as it closes: closed is when the app is back in front. */
function backInApp(): { done: Promise<void>; stop: () => void } {
  let stop = () => undefined as void;
  const done = new Promise<void>((resolve) => {
    let left = false;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'background') left = true;
      else if (state === 'active' && left) stop();
    });
    // No window came (a phone with printing turned off, say).
    const timer = setTimeout(() => {
      if (!left) stop();
    }, OPENS_MS);
    stop = () => {
      clearTimeout(timer);
      listener.remove();
      resolve();
    };
  });
  return { done, stop: () => stop() };
}

/** Opens the phone's own print window with the order; settles when it closes. Closing it without printing is fine. */
export async function printOrder(order: PartnerOrderDetails, store: string, locale: Locale): Promise<void> {
  const back = Platform.OS === 'android' ? backInApp() : undefined;
  usePrinting.setState(true, true);
  try {
    await Print.printAsync({ html: orderSheet(order, store, locale) });
    await back?.done;
  } catch (e) {
    if ((e as { code?: string }).code !== 'ERR_PRINT_INCOMPLETE') throw e;
  } finally {
    back?.stop();
    usePrinting.setState(false, true);
  }
}
