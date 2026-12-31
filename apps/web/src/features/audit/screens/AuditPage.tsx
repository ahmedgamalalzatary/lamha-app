'use client';

import type { AuditAction, AuditEntry } from '@tawsela/shared';
import { History } from 'lucide-react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, EmptyState, ErrorLine, LoadState } from '@/components/ui';
import { useAuditLog } from '../api/audit';

const ACTIONS: Record<AuditAction, string> = {
  'admin.create': 'إضافة مسؤول',
  'admin.password': 'إعادة تعيين كلمة مرور مسؤول',
  'admin.disable': 'إيقاف مسؤول',
  'admin.permissions': 'تعديل صلاحيات مسؤول',
  'admin.enable': 'تفعيل مسؤول',
  'partner.create': 'إضافة حساب متجر',
  'partner.password': 'إعادة تعيين كلمة مرور متجر',
  'partner.disable': 'إيقاف حساب متجر',
  'partner.enable': 'تفعيل حساب متجر',
  'store.create': 'إضافة متجر',
  'store.update': 'تعديل متجر',
  'store.import': 'رفع ملف بيانات متجر',
  'store.copy': 'نسخ شريك',
  'driver.document.upload': 'رفع مستند مندوب',
  'driver.document.delete': 'حذف مستند مندوب',
  'zone.create': 'إضافة منطقة',
  'zone.update': 'تعديل منطقة',
  'settings.delivery': 'تعديل رسوم التوصيل والدفع',
  'settings.delivery_tiers': 'تعديل جدول مسافات التوصيل',
  'settings.delivery_tiers_stores': 'تفعيل جدول المسافات لكل المتاجر',
  'settings.alerts': 'تعديل إعدادات التنبيهات',
  'settings.bot': 'تعديل مساعد وصّل',
  'settings.game': 'تعديل وصّلها',
  'driver.create': 'إضافة مندوب',
  'driver.password': 'إعادة تعيين كلمة مرور مندوب',
  'driver.disable': 'إيقاف مندوب',
  'driver.enable': 'تفعيل مندوب',
  'driver.schedule': 'تعديل نوبات مندوب',
  'driver.shift': 'بدء نوبة عمل لمندوب',
  'driver.fee': 'تعديل رسوم مندوب',
  'driver.fine': 'إضافة خصم لمندوب',
  'driver.fine.delete': 'حذف خصم مندوب',
  'driver.payout': 'صرف نقاط مندوب',
  'order.assign': 'تعيين كابتن لطلب',
  'order.cancel': 'إلغاء طلب',
  'order.status': 'تغيير حالة طلب',
  'order.edit': 'تعديل طلب',
  'product.commission': 'حق التطبيق على منتج',
  'category.commission': 'حق التطبيق على قسم',
  'regulation.create': 'إضافة لائحة',
  'regulation.update': 'تعديل لائحة',
  'record.create': 'إضافة مكافأة أو مخالفة',
  'record.update': 'تعديل مكافأة أو مخالفة',
  'record.delete': 'حذف مكافأة أو مخالفة',
  'driver.settle': 'تصفير حساب مندوب',
  'expense.create': 'إضافة مصروف',
  'expense.update': 'تعديل مصروف',
  'expense.delete': 'حذف مصروف',
  'expense_category.create': 'إضافة قسم مصاريف',
  'expense_category.update': 'تعديل قسم مصاريف',
  'expense_category.delete': 'حذف قسم مصاريف',
  'outreach.send': 'إرسال إشعار لعملاء من تقرير',
  'coupon.remind': 'تذكير بكوبون',
  'rating.hide': 'إخفاء تقييم',
  'rating.show': 'إظهار تقييم',
  'rating.reply': 'رد على تقييم',
  'driver.delete': 'حذف حساب مندوب',
  'partner.delete': 'حذف حساب شريك',
  'settings.drivers': 'تعديل نوبات العمل وقواعد المندوبين',
  'ticket.done': 'تغيير حالة شكوى أو اقتراح',
  'ticket.take': 'استلام شكوى أو اقتراح',
  'settings.ticket_bands': 'تعديل نطاقات أداء الشكاوى',
  'settings.support': 'تعديل أرقام التواصل',
  'campaign.send': 'إرسال إشعار تفاعلي',
  'customer.disable': 'إيقاف عميل',
  'customer.enable': 'تفعيل عميل',
  'customer.wallet': 'تعديل رصيد محفظة عميل',
  'customer.points': 'تعديل نقاط عميل',
  'settings.points': 'تعديل إعدادات النقاط',
  'settings.invites': 'تعديل مكافآت الدعوة',
  'settings.send_price': 'تعديل سعر ابعت أي حاجة',
  'coupon.create': 'إضافة كوبون',
  'coupon.update': 'تعديل كوبون',
  'coupon.delete': 'حذف كوبون',
  'coupon.link': 'ربط عملاء بكوبون',
  'coupon.unlink': 'شيل عميل من كوبون',
  'banner.create': 'إضافة بنر',
  'banner.update': 'تعديل بنر',
  'banner.delete': 'حذف بنر',
  'popup.create': 'إضافة إعلان منبثق',
  'popup.update': 'تعديل إعلان منبثق',
  'popup.delete': 'حذف إعلان منبثق',
  'product.discount': 'خصم منتج',
  'product.price': 'المحل غيّر سعر منتج',
  'settings.faq': 'تعديل الأسئلة المتكررة',
  'settings.chat_auto_reply': 'تعديل الرد التلقائي',
};

/** The fields' names as the forms show them; any other field keeps its own name. */
const FIELDS: Record<string, string> = {
  name: 'الاسم',
  active: 'مفعل',
  closedNow: 'مغلق الآن',
  deliveryFee: 'رسوم التوصيل',
  minimumOrder: 'الحد الأدنى للطلب',
  deliveryMinutes: 'مدة التوصيل',
  opensAt: 'يفتح',
  closesAt: 'يغلق',
  zoneId: 'المنطقة',
  corners: 'نقاط الحدود',
  phone: 'الهاتف',
  storeId: 'المتجر',
  pickupAllowed: 'الاستلام من المحل',
  layout: 'شكل القائمة',
  vertical: 'النوع',
  kind: 'الحركة',
  amount: 'المبلغ',
  note: 'السبب',
  balance: 'الرصيد بعدها',
  points: 'النقاط',
  earnEvery: 'كل كم ج.م = نقطة',
  pointValue: 'قيمة النقطة',
  minimum: 'الحد الأدنى للاستبدال',
  store: 'المحل',
  from: 'من',
  to: 'إلى',
  question: 'السؤال',
  answer: 'الإجابة',
  recipients: 'وصل لـ',
  skipped: 'اتساب',
  coupon: 'الكوبون',
  linked: 'اتربط بالكوبون',
};

const show = (v: unknown) => (v === true ? 'نعم' : v === false ? 'لا' : v === null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** "مفعل: لا · رسوم التوصيل: 20". */
const describe = (details: Record<string, unknown>) =>
  Object.entries(details)
    .map(([k, v]) => `${FIELDS[k] ?? k}: ${show(v)}`)
    .join(' · ');

const CAIRO = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "2026/11/24 12:30" in Cairo time, Latin digits (contract §7). */
function cairoTime(iso: string): string {
  const p = Object.fromEntries(CAIRO.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

/**
 * الإعدادات › سجل التغييرات (review F70): who changed admin and partner accounts, stores and zones,
 * and when, newest first. Generated passwords are never written. [Open] Not in Tawsilty's captures:
 * the name, columns and wording are ours, and the records are kept until the owner sets a retention.
 */
export function AuditPage() {
  const log = useAuditLog();
  const entries: AuditEntry[] = log.data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">سجل التغييرات</h1>
        <p className="text-sm text-tw-ink-2">من غيّر الحسابات والمتاجر والمناطق، ومتى.</p>
      </div>
      {log.isPending || (log.isError && !entries.length) ? (
        <LoadState error={log.isError ? errorMessage(log.error) : undefined} onRetry={() => void log.refetch()} />
      ) : entries.length === 0 ? (
        <EmptyState icon={History} title="لا توجد تغييرات بعد" />
      ) : (
        <>
          <DataTable
            label="سجل التغييرات"
            rows={entries}
            rowKey={(e) => e.id}
            columns={[
              { key: 'at', label: 'الوقت', value: (e) => e.at, render: (e) => <span dir="ltr">{cairoTime(e.at)}</span> },
              { key: 'actor', label: 'المسؤول', value: (e) => e.actor.name },
              { key: 'action', label: 'الإجراء', value: (e) => ACTIONS[e.action] ?? e.action, render: (e) => <span className="font-semibold">{ACTIONS[e.action] ?? e.action}</span> },
              { key: 'target', label: 'العنصر', value: (e) => e.target.name },
              { key: 'details', label: 'التفاصيل', wrap: true, value: (e) => describe(e.details), render: (e) => <span className="text-tw-ink-2">{describe(e.details)}</span> },
            ]}
          />
          {log.isFetchNextPageError ? <ErrorLine>{errorMessage(log.error)}</ErrorLine> : null}
          {log.hasNextPage ? (
            <Button tone="soft" className="self-start" loading={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>
              عرض المزيد
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
