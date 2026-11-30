// Crash reports (owner 2026-11-30): when the app's own code fails, the app shows "reset the app" instead
// of closing and sends what failed, on which phone and build, and the account if one was signed in. Only
// what a fix needs: no location, contacts, installed apps, IMEI or advertising id. Kept 90 days, then
// deleted. Read in the dashboard's تقارير الأعطال (admins only).

/** How long a report is kept before the hourly sweep deletes it. */
export const CRASH_REPORT_KEEP_DAYS = 90;
export const CRASH_REPORTS_PAGE_SIZE = 50;

/** Most each text field may hold; longer text is cut by the app before sending. */
export const CRASH_REPORT_LIMITS = { message: 1000, stack: 8000, componentStack: 4000, screen: 200, short: 100 } as const;

/** The phone, as expo-device and the screen report it. Every field is optional: a phone may not say. */
export interface CrashDevice {
  brand?: string;
  manufacturer?: string;
  model?: string;
  /** The maker's code for the model ("M2012K11AG"). */
  modelId?: string;
  osName?: string;
  osVersion?: string;
  /** Android's API level (33 = Android 13). */
  apiLevel?: number;
  /** In bytes. */
  totalMemory?: number;
  /** False on an emulator. */
  isDevice?: boolean;
  screenWidth?: number;
  screenHeight?: number;
  pixelRatio?: number;
  /** The phone's own language ("ar-EG") and time zone, not the app's. */
  locale?: string;
  timeZone?: string;
}

/** POST /v1/crash-reports: open to anyone, as a crash can happen signed out or on a refused build. */
export interface CrashReportInput {
  /** "Error", "TypeError" ... */
  name: string;
  message: string;
  stack?: string;
  /** Which components were drawing when it failed (React's component stack). */
  componentStack?: string;
  /** The route the app was on ("/(customer)/(tabs)/home"). */
  screen?: string;
  /** True when the app could not go on (it showed the reset screen); false for one it got past. */
  fatal: boolean;
  platform: 'android' | 'ios';
  build: number;
  /** "1.0.0" */
  version?: string;
  /** When it happened on the phone (ISO), as a report can be sent on the next launch. */
  happenedAt: string;
  device: CrashDevice;
}

/** One report as the dashboard reads it. */
export interface CrashReport extends CrashReportInput {
  id: number;
  /** The signed-in account that sent it, read from its sign-in (never from the report itself). */
  user: { id: number; name: string; phone: string } | null;
  receivedAt: string;
}

/** GET /v1/admin/crash-reports: newest first; `next` continues with `before`. */
export interface CrashReportPage {
  reports: CrashReport[];
  next: number | null;
}
