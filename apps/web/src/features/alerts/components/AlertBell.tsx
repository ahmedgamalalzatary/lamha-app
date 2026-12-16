'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ADMIN_ALERT_EVENT, type AdminAlert, type AdminAlertKind, type AdminAlertPush } from '@tawsela/shared';
import { AlertTriangle, Bell, ClipboardList, MessageCircle, MessageSquareWarning, Volume2, VolumeX, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { io } from 'socket.io-client';
import { api, apiOrigin } from '@/core/api/client';
import { renewAndReconnect } from '@/core/api/live-reconnect';
import { useMe } from '@/features/account/api/account';
import { useCan } from '@/features/auth/permissions';
import { ALERTS, useAlerts, useReadAlert, useReadAllAlerts } from '../api/alerts';
import { ringOnce, setMuted, unlockSound, useSound } from '../ring';

const ICONS: Record<AdminAlertKind, typeof Bell> = {
  order_new: ClipboardList,
  order_problem: AlertTriangle,
  chat_message: MessageCircle,
  driver_chat_message: MessageCircle,
  ticket_new: MessageSquareWarning,
};

/** "منذ 3 دقيقة", like the partner's order cards. */
function ago(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  return `منذ ${Math.floor(hours / 24)} يوم`;
}

/**
 * The admin bell's live side (A2), once per dashboard tab: each pushed alert refreshes the bell,
 * rings once and shows a toast, except for the admin whose own action raised it. The first click or
 * key anywhere unlocks the sound.
 */
export function AdminAlertsLive() {
  const can = useCan();
  const on = can('notifications.read');
  const me = useMe();
  const myId = me.data?.id;
  const queries = useQueryClient();
  const router = useRouter();
  const [toast, setToast] = useState<AdminAlert | null>(null);
  const read = useReadAlert();

  useEffect(() => {
    document.addEventListener('pointerdown', unlockSound);
    document.addEventListener('keydown', unlockSound);
    return () => {
      document.removeEventListener('pointerdown', unlockSound);
      document.removeEventListener('keydown', unlockSound);
    };
  }, []);

  useEffect(() => {
    if (!on || myId === undefined) return;
    const socket = io(apiOrigin, { transports: ['websocket'], auth: (cb) => cb({ token: api.session()?.accessToken ?? '' }) });
    let cancelRetry: (() => void) | undefined;
    socket.on(ADMIN_ALERT_EVENT, (push: AdminAlertPush) => {
      void queries.invalidateQueries({ queryKey: ALERTS });
      if (push.readBy === myId) return;
      ringOnce();
      setToast(push.alert);
    });
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return;
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => api.request('/admin/alerts'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
    };
  }, [on, myId, queries]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  const Icon = ICONS[toast.kind];
  return (
    <div role="status" className="fixed bottom-4 end-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border border-tw-line bg-white p-4 shadow-lg">
      <Icon className={`mt-0.5 size-5 shrink-0 ${toast.kind === 'order_problem' ? 'text-tw-danger' : 'text-tw'}`} aria-hidden />
      <button
        type="button"
        className="flex min-w-0 flex-1 flex-col gap-0.5 text-start"
        onClick={() => {
          read.mutate(toast.id);
          if (toast.link) router.push(toast.link);
          setToast(null);
        }}
      >
        <span className="text-sm font-bold">{toast.title}</span>
        {toast.body ? <span className="line-clamp-2 text-xs text-tw-ink-2">{toast.body}</span> : null}
      </button>
      <button type="button" aria-label="إغلاق" onClick={() => setToast(null)} className="text-tw-ink-2 hover:text-tw-ink">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** The bell with its unread count and list (A2). Hidden without notifications.read. */
export function AlertBell() {
  const can = useCan();
  const on = can('notifications.read');
  const alerts = useAlerts(on);
  const read = useReadAlert();
  const readAll = useReadAllAlerts();
  const sound = useSound();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // The list floats above everything (the sidebar scrolls and would cut it), placed under the bell and kept on screen.
  const [place, setPlace] = useState<{ top: number; left: number; width: number } | null>(null);
  const toggle = () => {
    if (open) return setOpen(false);
    const r = button.current?.getBoundingClientRect();
    if (r) {
      const width = Math.min(384, window.innerWidth - 16);
      setPlace({ top: r.bottom + 8, width, left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)) });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const inside = [box.current, list.current].some((el) => el?.contains(e.target as Node));
      if (!inside) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!on) return null;
  const pages = alerts.data?.pages ?? [];
  const rows = pages.flatMap((p) => p.alerts);
  const unread = pages[0]?.unread ?? 0;

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={unread ? `التنبيهات، ${unread} غير مقروء` : 'التنبيهات'}
        aria-expanded={open}
        onClick={toggle}
        className="relative grid size-10 place-items-center rounded-lg text-tw-ink hover:bg-tw-input"
      >
        <Bell className="size-5" aria-hidden />
        {unread ? (
          <span className="absolute -top-0.5 -end-0.5 grid min-w-5 place-items-center rounded-full bg-tw-danger px-1 text-[11px] font-bold leading-5 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {!sound.unlocked && !sound.muted ? (
        <button
          type="button"
          onClick={unlockSound}
          className="absolute top-full mt-1 whitespace-nowrap rounded-full bg-tw-50 px-2 py-0.5 text-[11px] font-semibold text-tw-700 start-0"
        >
          تفعيل الصوت
        </button>
      ) : null}

      {open && place
        ? createPortal(
            <div ref={list} style={place} className="fixed z-[60] flex max-h-[70vh] flex-col overflow-hidden rounded-xl border border-tw-line bg-white shadow-lg">
              <div className="flex items-center justify-between gap-2 border-b border-tw-line px-4 py-3">
                <span className="font-bold">التنبيهات</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={sound.muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                    onClick={() => setMuted(!sound.muted)}
                    className="text-tw-ink-2 hover:text-tw-ink"
                  >
                    {sound.muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
                  </button>
                  <button type="button" disabled={!unread || readAll.isPending} onClick={() => readAll.mutate()} className="text-xs font-semibold text-tw-700 disabled:text-tw-ink-2">
                    تحديد الكل كمقروء
                  </button>
                </div>
              </div>
              <ul className="flex-1 overflow-y-auto">
                {alerts.isPending ? (
                  <li className="p-6 text-center text-sm text-tw-ink-2">جاري التحميل…</li>
                ) : rows.length === 0 ? (
                  <li className="p-6 text-center text-sm text-tw-ink-2">لا توجد تنبيهات</li>
                ) : (
                  rows.map((a) => {
                    const Icon = ICONS[a.kind];
                    return (
                      <li key={a.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!a.read) read.mutate(a.id);
                            setOpen(false);
                            if (a.link) router.push(a.link);
                          }}
                          className={`flex w-full items-start gap-3 border-b border-tw-line px-4 py-3 text-start last:border-b-0 hover:bg-tw-surface ${a.read ? '' : 'bg-tw-50'}`}
                        >
                          <Icon className={`mt-0.5 size-5 shrink-0 ${a.kind === 'order_problem' ? 'text-tw-danger' : 'text-tw'}`} aria-hidden />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className={`text-sm ${a.read ? 'font-medium' : 'font-bold'}`}>{a.title}</span>
                            {a.body ? <span className="line-clamp-2 text-xs text-tw-ink-2">{a.body}</span> : null}
                            <span className="text-[11px] text-tw-ink-2">{ago(a.at)}</span>
                          </span>
                          {a.read ? null : <span className="mt-2 size-2 shrink-0 rounded-full bg-tw" aria-label="غير مقروء" />}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
              {alerts.hasNextPage ? (
                <button type="button" onClick={() => void alerts.fetchNextPage()} disabled={alerts.isFetchingNextPage} className="border-t border-tw-line py-2 text-sm font-semibold text-tw-700">
                  المزيد
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
