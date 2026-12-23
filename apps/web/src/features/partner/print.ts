'use client';

import type { PartnerOrderDetails } from '@tawsela/shared';
import { useSyncExternalStore } from 'react';
import { rememberPrinted } from './print-logic';

/**
 * The store's printing on the web (owner, 2026-12-23, as on the partner app): one order sheet at a time
 * (PartnerPrintHost puts it on the page and opens the browser's print window), and the
 * "طباعة الطلبات تلقائيًا" switch, kept in this browser and off at first.
 */

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  // Another tab switched it or printed an order.
  window.addEventListener('storage', l);
  return () => {
    listeners.delete(l);
    window.removeEventListener('storage', l);
  };
};

/* The sheet being printed. */

let sheet: PartnerOrderDetails | null = null;

/** Puts the order's sheet up for printing; false while another one is printing. */
export function printOrder(order: PartnerOrderDetails): boolean {
  if (sheet) return false;
  sheet = order;
  notify();
  return true;
}

/** The print window closed (printed or not). */
export function printDone(): void {
  sheet = null;
  notify();
}

export const usePrintSheet = () => useSyncExternalStore(subscribe, () => sheet, () => null);

/* طباعة الطلبات تلقائيًا. */

const KEY = 'tw.partner.autoPrint';
type AutoPrint = { on: boolean; printed: number[] };
const OFF: AutoPrint = { on: false, printed: [] };
let raw: string | null = null;
let cached = OFF;

/** Read from this browser each time, so a cleared storage or another tab is seen; the same object while unchanged. */
function read(): AutoPrint {
  const now = window.localStorage.getItem(KEY);
  if (now === raw) return cached;
  raw = now;
  try {
    const v = JSON.parse(now ?? '') as Partial<AutoPrint>;
    cached = { on: v.on === true, printed: Array.isArray(v.printed) ? v.printed.filter(Number.isInteger) : [] };
  } catch {
    cached = OFF;
  }
  return cached;
}

function write(next: AutoPrint): void {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  notify();
}

export const useAutoPrint = () => useSyncExternalStore(subscribe, read, () => OFF);
export const setAutoPrint = (on: boolean) => write({ ...read(), on });
export const markPrinted = (id: number) => write({ ...read(), printed: rememberPrinted(read().printed, id) });
