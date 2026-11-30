import AsyncStorage from '@react-native-async-storage/async-storage';
import { CRASH_REPORT_LIMITS } from '@tawsela/shared';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { reloadAppAsync } from 'expo';
import { session, useSession } from '@/core/auth/session';
import { CrashBoundary } from '@/core/crash/CrashBoundary';
import { buildReport, CRASH_QUEUE_KEY, flushCrashReports, installCrashHandler, reportCrash, setCrashScreen, useCrash } from '@/core/crash/crash-report';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

// A store build to report under (app.config.ts sets it in a real build).
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { name: 'Wassal', slug: 'wassal', version: '1.0.0', android: { versionCode: 105 }, ios: { buildNumber: '105' } } },
}));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), reloadAppAsync: jest.fn(async () => undefined) }));

/** React Native's ErrorUtils, which Jest does not have: the crash handler installs over this one. */
const rnHandler = jest.fn();
let globalHandler: (error: unknown, isFatal?: boolean) => void = rnHandler;
(globalThis as { ErrorUtils?: unknown }).ErrorUtils = {
  getGlobalHandler: () => globalHandler,
  setGlobalHandler: (h: typeof globalHandler) => {
    globalHandler = h;
  },
};
installCrashHandler();

function Boom(): never {
  throw new TypeError("Cannot read property 'id' of undefined");
}

const rows = () =>
  sql<{ user_id: number | null; name: string; message: string; screen: string | null; fatal: number; build: number; component_stack: string | null; device: unknown }[]>(
    'SELECT user_id, name, message, screen, fatal, build, component_stack, device FROM crash_reports ORDER BY id',
  );
const queued = async () => JSON.parse((await AsyncStorage.getItem(CRASH_QUEUE_KEY)) ?? '[]') as unknown[];

let customer: number;

beforeEach(async () => {
  await AsyncStorage.clear();
  await session.signOutLocally();
  await resetDb();
  useCrash.setState({ crashed: false });
  rnHandler.mockClear();
  jest.mocked(reloadAppAsync).mockClear();
  customer = await insertUser('customer', '01554459196');
  // React prints a caught drawing error; the test means to cause it.
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('crash reports (owner 2026-11-30; real API)', () => {
  it('a screen that fails to draw shows the reset screen and sends the report with the signed-in account', async () => {
    await session.signIn(await signInAs('01554459196'));
    setCrashScreen('/(customer)/(tabs)/home');
    await render(
      <CrashBoundary>
        <Boom />
      </CrashBoundary>,
    );

    expect(await screen.findByRole('header', { name: 'حصلت مشكلة' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'إعادة ضبط التطبيق' })).toBeOnTheScreen();
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    const [row] = await rows();
    expect(row).toMatchObject({ user_id: customer, name: 'TypeError', message: "Cannot read property 'id' of undefined", screen: '/(customer)/(tabs)/home', fatal: 1, build: 105 });
    expect(row!.component_stack).toContain('Boom');
    expect(row!.device).toEqual(expect.any(Object));
    expect(await queued()).toEqual([]);
  });

  it('a report that cannot be sent waits on the phone and goes on the next try', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await render(
      <CrashBoundary>
        <Boom />
      </CrashBoundary>,
    );
    expect(await screen.findByRole('header', { name: 'حصلت مشكلة' })).toBeOnTheScreen();
    await waitFor(async () => expect(await queued()).toHaveLength(1));
    expect(await rows()).toEqual([]);

    // Back online (the next launch): sent once, signed out, so with no account.
    fetchSpy.mockRestore();
    await flushCrashReports();
    expect(await queued()).toEqual([]);
    expect(await rows()).toEqual([expect.objectContaining({ user_id: null, fatal: 1 })]);
  });

  it('a fatal error outside drawing shows the reset screen instead of closing; any other is reported and passed on', async () => {
    await render(
      <CrashBoundary>
        <></>
      </CrashBoundary>,
    );
    await act(() => globalHandler(new Error('timer failed'), false));
    expect(rnHandler).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('header', { name: 'حصلت مشكلة' })).toBeNull();

    await act(() => globalHandler(new Error('press failed'), true));
    expect(await screen.findByRole('header', { name: 'حصلت مشكلة' })).toBeOnTheScreen();
    // React Native's own handler would close the app: it is not called for a fatal one.
    expect(rnHandler).toHaveBeenCalledTimes(1);
    await waitFor(async () => expect((await rows()).map((r) => [r.message, r.fatal])).toEqual([['timer failed', 0], ['press failed', 1]]));
  });

  it('"reset the app" signs out, deletes what the app saved except unsent reports, and starts it again', async () => {
    await session.signIn(await signInAs('01554459196'));
    await AsyncStorage.multiSet([
      ['tawsela.guest.carts', '{"state":{"carts":{"1":[]}}}'],
      ['tawsela.locale', 'en'],
      [CRASH_QUEUE_KEY, JSON.stringify([buildReport(new Error('unsent'), { fatal: true })])],
    ]);
    // The unsent report stays put while the reset runs: the API is not reachable for it.
    const realFetch = globalThis.fetch;
    jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      String(input).includes('/crash-reports') ? Promise.reject(new TypeError('Network request failed')) : realFetch(input, init),
    );
    useCrash.setState({ crashed: true });
    await render(
      <CrashBoundary>
        <></>
      </CrashBoundary>,
    );

    await fireEvent.press(await screen.findByRole('button', { name: 'إعادة ضبط التطبيق' }));

    await waitFor(() => expect(reloadAppAsync).toHaveBeenCalledTimes(1));
    expect(useSession.getState().status).toBe('signedOut');
    expect(await AsyncStorage.getAllKeys()).toEqual([CRASH_QUEUE_KEY]);
    expect(await queued()).toHaveLength(1);
  });

  it('says so when the app could not start again', async () => {
    jest.mocked(reloadAppAsync).mockRejectedValueOnce(new Error('no reload'));
    useCrash.setState({ crashed: true });
    await render(
      <CrashBoundary>
        <></>
      </CrashBoundary>,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'إعادة ضبط التطبيق' }));
    expect(await screen.findByText('معرفناش نفتح التطبيق من جديد. اقفله وافتحه تاني.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'إعادة ضبط التطبيق' })).toBeEnabled();
  });

  it('cuts text to what the API takes, and reports nothing without a store build (web)', () => {
    const e = new Error('x'.repeat(CRASH_REPORT_LIMITS.message + 50));
    e.stack = 's'.repeat(CRASH_REPORT_LIMITS.stack + 50);
    const report = buildReport(e, { fatal: false, componentStack: 'c'.repeat(CRASH_REPORT_LIMITS.componentStack + 50) }, { build: 105, platform: 'android' });
    expect(report!.message).toHaveLength(CRASH_REPORT_LIMITS.message);
    expect(report!.stack).toHaveLength(CRASH_REPORT_LIMITS.stack);
    expect(report!.componentStack).toHaveLength(CRASH_REPORT_LIMITS.componentStack);
    expect(report).toMatchObject({ platform: 'android', build: 105, version: '1.0.0', fatal: false });
    // expo-device's Jest stand-in gives an object for the memory: a value of the wrong kind is left out.
    expect(report!.device).toMatchObject({ brand: 'mock', locale: 'en-US' });
    expect(report!.device).not.toHaveProperty('totalMemory');
    // Something thrown that is not an Error still says what it was.
    expect(buildReport('plain text', { fatal: true }, { build: 1, platform: 'ios' })).toMatchObject({ name: 'Error', message: 'plain text' });
    // One JSON cannot write (it points at itself) still makes a report.
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(buildReport(loop, { fatal: true }, { build: 1, platform: 'ios' })).toMatchObject({ message: '[object Object]' });
    expect(buildReport(e, { fatal: true }, null)).toBeNull();
  });

  it('two failures at the same moment are both kept and sent', async () => {
    await Promise.all([reportCrash(new Error('first'), { fatal: false }), reportCrash(new Error('second'), { fatal: true })]);
    expect(await queued()).toEqual([]);
    expect((await rows()).map((r) => r.message).sort()).toEqual(['first', 'second']);
  });

  it('a report is saved at once, even while an earlier send still waits on the network', async () => {
    // The first send hangs until the test lets it go.
    let release!: () => void;
    const realFetch = globalThis.fetch;
    let held = true;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (held && String(input).includes('/crash-reports')) await new Promise<void>((r) => (release = r));
      return realFetch(input, init);
    });
    const first = reportCrash(new Error('first'), { fatal: false });
    await waitFor(() => expect(release).toBeDefined());
    const second = reportCrash(new Error('second'), { fatal: true });
    // Saved while the first send is still out: a reset now would keep it.
    await waitFor(async () => expect((await queued()).map((r) => (r as { message: string }).message)).toEqual(['first', 'second']));

    held = false;
    release();
    await Promise.all([first, second]);
    expect(await queued()).toEqual([]);
    expect((await rows()).map((r) => r.message)).toEqual(['first', 'second']);
  });

  it('a reset that cannot delete the saved data stops and says so, and does not start the app again', async () => {
    jest.spyOn(AsyncStorage, 'multiRemove').mockRejectedValueOnce(new Error('storage broken'));
    useCrash.setState({ crashed: true });
    await render(
      <CrashBoundary>
        <></>
      </CrashBoundary>,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'إعادة ضبط التطبيق' }));
    expect(await screen.findByText('معرفناش نفتح التطبيق من جديد. اقفله وافتحه تاني.')).toBeOnTheScreen();
    expect(reloadAppAsync).not.toHaveBeenCalled();
  });
});
