import AsyncStorage from '@react-native-async-storage/async-storage';
import { CRASH_REPORT_LIMITS, type CrashDevice, type CrashReportInput } from '@tawsela/shared';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { getCalendars, getLocales } from 'expo-localization';
import { Dimensions, PixelRatio } from 'react-native';
import { create } from 'zustand';
import { ApiRequestError, api } from '../api/client';
import { appBuild } from '../version/app-update';

/**
 * Crash reports (owner 2026-11-30). When the app's own code fails it shows "reset the app" instead of
 * closing (CrashBoundary), and sends what failed, the screen, the build and the phone to the API. A
 * report is saved on the phone first and sent when it can: at once, or on a later launch.
 */

/** Reports still to send. Kept through "reset the app", which clears everything else. */
export const CRASH_QUEUE_KEY = 'tawsela.crash.queue';
/** A crash loop sends a few reports, not hundreds: the oldest beyond this are dropped. */
const QUEUE_MAX = 5;

/** The app could not go on: the whole app is the reset screen. */
export const useCrash = create<{ crashed: boolean }>(() => ({ crashed: false }));

/** The route on screen, kept by the root layout for the report. */
let currentScreen: string | undefined;
export const setCrashScreen = (path: string) => {
  currentScreen = path;
};

const cut = (text: string | null | undefined, max: number) => (text ? text.slice(0, max) : undefined);

/** Only what a fix needs (no location, contacts, installed apps or ids). A field the phone does not give is left out. */
export function deviceInfo(): CrashDevice {
  const { width, height } = Dimensions.get('screen');
  // A phone (or a library's stand-in) can give an odd value; one of the wrong kind is left out, so the
  // API never refuses the whole report over it.
  const text = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, CRASH_REPORT_LIMITS.short) : undefined);
  const whole = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined);
  const size = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
  const info: CrashDevice = {
    brand: text(Device.brand),
    manufacturer: text(Device.manufacturer),
    model: text(Device.modelName),
    modelId: text(Device.modelId),
    osName: text(Device.osName),
    osVersion: text(Device.osVersion),
    apiLevel: whole(Device.platformApiLevel),
    totalMemory: whole(Device.totalMemory),
    isDevice: typeof Device.isDevice === 'boolean' ? Device.isDevice : undefined,
    screenWidth: size(Math.round(width)),
    screenHeight: size(Math.round(height)),
    pixelRatio: size(PixelRatio.get()),
    locale: text(getLocales()[0]?.languageTag),
    timeZone: text(getCalendars()[0]?.timeZone),
  };
  return Object.fromEntries(Object.entries(info).filter(([, v]) => v !== undefined)) as CrashDevice;
}

/** The report for one failure, or null without a store build (the web preview) to report it under. */
export function buildReport(
  error: unknown,
  opts: { fatal: boolean; componentStack?: string | null },
  me = appBuild(),
  now = new Date(),
): CrashReportInput | null {
  if (!me) return null;
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error) ?? String(error));
  const report: CrashReportInput = {
    name: cut(e.name, CRASH_REPORT_LIMITS.short) || 'Error',
    message: cut(e.message, CRASH_REPORT_LIMITS.message) ?? '',
    stack: cut(e.stack, CRASH_REPORT_LIMITS.stack),
    componentStack: cut(opts.componentStack, CRASH_REPORT_LIMITS.componentStack),
    screen: cut(currentScreen, CRASH_REPORT_LIMITS.screen),
    fatal: opts.fatal,
    platform: me.platform,
    build: me.build,
    version: cut(Constants.expoConfig?.version, CRASH_REPORT_LIMITS.short),
    happenedAt: now.toISOString(),
    device: deviceInfo(),
  };
  return Object.fromEntries(Object.entries(report).filter(([, v]) => v !== undefined)) as unknown as CrashReportInput;
}

async function readQueue(): Promise<CrashReportInput[]> {
  const raw = await AsyncStorage.getItem(CRASH_QUEUE_KEY).catch(() => null);
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? (list as CrashReportInput[]) : [];
  } catch {
    return [];
  }
}

const writeQueue = (list: CrashReportInput[]) =>
  (list.length ? AsyncStorage.setItem(CRASH_QUEUE_KEY, JSON.stringify(list)) : AsyncStorage.removeItem(CRASH_QUEUE_KEY)).catch(() => undefined);

/** One send at a time, so a report is never sent twice. */
let flushing: Promise<void> | null = null;

/**
 * Sends the saved reports, oldest first. A sent one, or one the API refuses as malformed (it never
 * would be taken), leaves the queue; one that cannot get through now (offline, server down, too many)
 * waits for the next try.
 */
export function flushCrashReports(): Promise<void> {
  flushing ??= (async () => {
    try {
      const queue = await readQueue();
      while (queue.length) {
        try {
          await api('/crash-reports', { method: 'POST', body: queue[0] });
        } catch (e) {
          const refused = e instanceof ApiRequestError && e.status >= 400 && e.status < 500 && e.status !== 429;
          if (!refused) break;
        }
        queue.shift();
        await writeQueue(queue);
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Saves the failure's report, then tries to send it. Never throws: reporting must not fail the app again. */
export async function reportCrash(error: unknown, opts: { fatal: boolean; componentStack?: string | null }): Promise<void> {
  try {
    const report = buildReport(error, opts);
    if (!report) return;
    // Wait for a send under way, so this report is not written over a queue it is shortening.
    await flushing;
    await writeQueue([...(await readQueue()), report].slice(-QUEUE_MAX));
    await flushCrashReports();
  } catch {
    // Nothing more to do: the app is already showing the reset screen.
  }
}

interface ErrorUtilsLike {
  getGlobalHandler(): (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
}

let installed = false;

/**
 * React Native's last stop for an error thrown outside drawing (a press, a timer). A fatal one would close
 * the app: it shows the reset screen instead. Others are reported and go on to React Native's own handler.
 */
export function installCrashHandler(): void {
  const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (installed || !utils) return;
  installed = true;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    void reportCrash(error, { fatal: !!isFatal });
    if (isFatal) useCrash.setState({ crashed: true });
    else previous(error, isFatal);
  });
}
