'use client';

import { CATALOG, isEgyptianMobile, normalizePhone, type StoreCopied, type StoreCopyInput } from '@tawsela/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { PasswordShown } from '@/components/PasswordShown';
import { Button, Dialog, ErrorLine, TextField } from '@/components/ui';

/**
 * نسخ الشريك (item 17): a new store with everything of this one (settings, categories, products,
 * choices, photos, the store's codes switched off) but none of its history, and a new partner
 * account on it. The copy starts hidden; the password shows once, then its page opens.
 */
export function StoreCopyButton({ storeId, storeName }: { storeId: number; storeName: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`${storeName} - نسخة`);
  const [partner, setPartner] = useState({ firstName: '', lastName: '', phone: '' });
  const [done, setDone] = useState<StoreCopied | null>(null);
  const copy = useMutation({
    mutationFn: (body: StoreCopyInput) => api.request<StoreCopied>(`/admin/stores/${storeId}/copy`, { method: 'POST', body }),
    onSuccess: (res) => {
      void client.invalidateQueries();
      setOpen(false);
      setDone(res);
    },
  });
  const ready = name.trim() !== '' && partner.firstName.trim() !== '' && isEgyptianMobile(normalizePhone(partner.phone));

  return (
    <>
      <Button tone="soft" className="h-9 px-4" onClick={() => setOpen(true)}>
        <Copy className="size-4" aria-hidden />
        نسخ الشريك
      </Button>

      {open ? (
        <Dialog title="نسخ الشريك" onClose={() => !copy.isPending && setOpen(false)}>
          <p className="text-sm text-tw-ink-2">
            متجر جديد بكل بيانات «{storeName}»: الإعدادات والأقسام والمنتجات والإضافات والصور، وأكواد الخصم بتاعته متوقفة بأكواد جديدة. من غير الطلبات والتقييمات والفلوس والمحادثات
            وأماكنه في الرئيسية. المتجر الجديد بيبدأ مخفي، وليه حساب شريك جديد.
          </p>
          <TextField label="اسم المتجر الجديد" value={name} maxLength={CATALOG.nameMaxLength} onChange={(e) => setName(e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="الاسم الأول للشريك" value={partner.firstName} onChange={(e) => setPartner((p) => ({ ...p, firstName: e.target.value }))} />
            <TextField label="اسم العائلة" value={partner.lastName} onChange={(e) => setPartner((p) => ({ ...p, lastName: e.target.value }))} />
          </div>
          <TextField
            label="رقم هاتف الشريك"
            value={partner.phone}
            onChange={(e) => setPartner((p) => ({ ...p, phone: e.target.value }))}
            inputMode="tel"
            dir="ltr"
            placeholder="01xxxxxxxxx"
          />
          {copy.error ? <ErrorLine>{errorMessage(copy.error)}</ErrorLine> : null}
          <div className="flex gap-3">
            <Button
              className="flex-1"
              disabled={!ready}
              loading={copy.isPending}
              onClick={() =>
                copy.mutate({
                  name: name.trim(),
                  partner: { firstName: partner.firstName.trim(), lastName: partner.lastName.trim(), phone: normalizePhone(partner.phone) },
                })
              }
            >
              نسخ
            </Button>
            <Button tone="soft" className="flex-1" disabled={copy.isPending} onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </div>
        </Dialog>
      ) : null}

      {done ? (
        <PasswordShown
          password={done.partner.password}
          onClose={() => {
            const id = done.store.id;
            setDone(null);
            router.push(`/stores/${id}`);
          }}
        />
      ) : null}
    </>
  );
}
