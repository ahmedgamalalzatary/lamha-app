import { act, renderHook } from '@testing-library/react-native';
import { createAudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { AppState, type AppStateStatus, Vibration } from 'react-native';
import { useNewOrderRing } from '@/features/partner/hooks/ring-loop';
import { forgetRings, pushBehavior, ringNewOrder } from '@/features/partner/ring';

const ringPush = (path: string) => ({ ring: true, path });
const shown = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false };
const quiet = { ...shown, shouldShowBanner: false };
const loud = { ...shown, shouldPlaySound: true };

/** The one player the fake expo-audio hands out (jest.setup.ts): `playing` is what the phone sounds. */
const player = createAudioPlayer(null) as unknown as { playing: boolean; loop: boolean };
let buzzing = false;
let phone: (state: AppStateStatus) => void;

beforeEach(() => {
  forgetRings();
  jest.clearAllMocks();
  player.playing = false;
  buzzing = false;
  jest.spyOn(Vibration, 'vibrate').mockImplementation((_pattern, repeat) => void (buzzing = repeat === true));
  jest.spyOn(Vibration, 'cancel').mockImplementation(() => void (buzzing = false));
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
    if (type === 'change') phone = listener as typeof phone;
    return { remove: jest.fn() } as never;
  });
});

describe('the ring while the app is open (owner, 2026-12-21: without stopping until accepted or rejected)', () => {
  const start = (waiting: boolean, sound = true) => renderHook((p: { waiting: boolean; sound: boolean }) => useNewOrderRing(p.waiting, p.sound), { initialProps: { waiting, sound } });

  it('sounds and buzzes over and over while an order waits, and stops when none does', async () => {
    const hook = await start(false);
    expect(player.playing).toBe(false);
    await hook.rerender({ waiting: true, sound: true });
    expect(player).toMatchObject({ playing: true, loop: true });
    expect(buzzing).toBe(true);
    await hook.rerender({ waiting: false, sound: true });
    expect(player.playing).toBe(false);
    expect(buzzing).toBe(false);
  });

  it('"صوت الإشعار" off: it only buzzes', async () => {
    await start(true, false);
    expect(player.playing).toBe(false);
    expect(buzzing).toBe(true);
  });

  it('in the background the pushes ring instead; back in the app it rings again', async () => {
    await start(true);
    await act(async () => phone('background'));
    expect(player.playing).toBe(false);
    expect(buzzing).toBe(false);
    await act(async () => phone('active'));
    expect(player.playing).toBe(true);
    expect(buzzing).toBe(true);
  });

  it('signing out (the partner area closes) stops it', async () => {
    const hook = await start(true);
    await hook.unmount();
    expect(player.playing).toBe(false);
    expect(buzzing).toBe(false);
  });

  it("clears the new-order notifications once answered, which stops a push's long tone; others stay", async () => {
    const row = (identifier: string, data: object) => ({ request: { identifier, content: { data } } });
    jest.mocked(Notifications.getPresentedNotificationsAsync).mockResolvedValue([row('order', ringPush('/partner-order/7')), row('chat', { path: '/support-chat' })] as never);
    const hook = await start(true);
    jest.mocked(Notifications.dismissNotificationAsync).mockClear();
    await hook.rerender({ waiting: false, sound: true });
    await act(async () => undefined);
    expect(jest.mocked(Notifications.dismissNotificationAsync).mock.calls).toEqual([['order']]);
  });
});

describe("a store's new order shows once in the open app, whether the live connection or the push hears it first", () => {
  const open = () => renderHook(() => useNewOrderRing(false, true));

  it('the live connection shows a notification with no tone of its own: the ring is the loop', async () => {
    await open();
    await ringNewOrder({ id: 7, code: '100007' }, 'ar');
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: { title: 'طلب جديد', body: 'وصلك طلب جديد #100007', sound: undefined, data: { path: '/partner-order/7', ring: true, local: true } },
      trigger: null,
    });
    expect(pushBehavior({ ...ringPush('/partner-order/7'), local: true }, true)).toEqual(shown);
    expect(pushBehavior(ringPush('/partner-order/7'), true)).toEqual(quiet);
  });

  it('the push came first: it shows, and the live connection then adds nothing', async () => {
    await open();
    expect(pushBehavior(ringPush('/partner-order/8'), true)).toEqual(shown);
    await ringNewOrder({ id: 8, code: '100008' }, 'ar');
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('if the notification could not be made, the push for that order still shows', async () => {
    await open();
    jest.mocked(Notifications.scheduleNotificationAsync).mockRejectedValueOnce(new Error('no permission'));
    await ringNewOrder({ id: 10, code: '100010' }, 'ar');
    expect(pushBehavior(ringPush('/partner-order/10'), true)).toEqual(shown);
  });

  it('with no partner area open to ring, every push rings by itself', () => {
    expect(pushBehavior(ringPush('/partner-order/11'), true)).toEqual(loud);
    expect(pushBehavior(ringPush('/partner-order/11'), true)).toEqual(loud);
    expect(pushBehavior(ringPush('/partner-order/11'), false)).toEqual(shown);
  });

  it('other pushes are shown as before', async () => {
    await open();
    expect(pushBehavior({ path: '/order/1' }, true)).toEqual(loud);
    expect(pushBehavior(undefined, true)).toEqual(loud);
  });
});
