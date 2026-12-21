import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PartnerOrder } from '@tawsela/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { toast } from '@/components/Toast';
import { translate, useLocale } from '@/core/i18n';
import { usePartnerOrder, usePartnerStore } from './api/partner';
import { printOrder, usePrinting } from './print';

/** Orders remembered as printed; far more than ever wait at once. */
const KEEP = 200;

/**
 * "طباعة الطلبات تلقائيًا" (owner, 2026-12-21), kept on this phone and off at first: a store may have
 * several phones, and only the one with the printer should print.
 */
export const useAutoPrint = create<{ on: boolean; printed: number[] }>()(
  persist((): { on: boolean; printed: number[] } => ({ on: false, printed: [] }), { name: 'tawsela.autoPrint', storage: createJSONStorage(() => AsyncStorage) }),
);

/**
 * While the partner app is open: each new order opens the phone's print window by itself, before قبول or
 * رفض, once, the oldest first and one at a time. The phone always asks for the last tap on "print".
 */
export function usePrintNewOrders(waiting: PartnerOrder[] | undefined): void {
  const { on, printed } = useAutoPrint();
  const printing = usePrinting();
  const locale = useLocale();
  const store = usePartnerStore().data?.name;
  const next = on && !printing ? waiting?.findLast((o) => !printed.includes(o.id))?.id : undefined;
  const order = usePartnerOrder(next).data;

  useEffect(() => {
    if (next === undefined || order?.id !== next || store === undefined) return;
    useAutoPrint.setState((s) => ({ printed: [...s.printed, next].slice(-KEEP) }));
    void printOrder(order, store, locale).catch(() => toast.show(translate('partner.printFailed', locale), 'error'));
  }, [next, order, store, locale]);
}
