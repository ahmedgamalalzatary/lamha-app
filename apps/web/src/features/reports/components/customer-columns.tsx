'use client';

import type { ReportCustomer } from '@tawsela/shared';
import { Bell, BellOff } from 'lucide-react';
import type { ReportColumn } from './ReportTable';

/** The name (first: the selection box reads it), the 🔔 and the phone of every customer table. */
export function customerColumns<T extends ReportCustomer>(): ReportColumn<T>[] {
  return [
    { key: 'name', label: 'الاسم', value: (c) => c.name },
    {
      key: 'bell',
      label: '🔔',
      value: (c) => (c.canNotify ? 'يوصله إشعارات' : 'لا يوصله إشعارات'),
      render: (c) =>
        c.canNotify ? (
          <Bell role="img" aria-label="يوصله إشعارات" className="size-4 text-tw-ok" />
        ) : (
          <BellOff role="img" aria-label="لا يوصله إشعارات" className="size-4 text-tw-ink-2" />
        ),
    },
    { key: 'phone', label: 'رقم الموبايل', value: (c) => c.phone },
    { key: 'state', label: 'الحساب', value: (c) => (c.disabled ? 'موقوف' : 'شغال') },
    { key: 'signedUp', label: 'تاريخ التسجيل', value: (c) => c.signedUp },
  ];
}
