import * as Notifications from 'expo-notifications';
import { Vibration } from 'react-native';
import { forgetRings, pushBehavior, ringNewOrder } from '@/features/partner/ring';

const ringPush = (path: string) => ({ ring: true, path });
const quiet = { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false };
const loud = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };

beforeEach(() => {
  forgetRings();
  jest.clearAllMocks();
});

describe("a store's new order rings once, whether the live connection or the push hears it first", () => {
  it('the live connection rings: vibration, and a notification with the new-order tone', async () => {
    const vibrate = jest.spyOn(Vibration, 'vibrate');
    await ringNewOrder({ id: 7, code: '100007' }, 'ar', true);
    expect(vibrate).toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: { title: 'طلب جديد', body: 'وصلك طلب جديد #100007', sound: 'new_order.wav', data: { path: '/partner-order/7', ring: true, local: true } },
      trigger: null,
    });
    // Its own notification shows and rings; the push for the same order that follows stays quiet.
    expect(pushBehavior({ ...ringPush('/partner-order/7'), local: true }, true)).toEqual(loud);
    expect(pushBehavior(ringPush('/partner-order/7'), true)).toEqual(quiet);
  });

  it('the push came first: it rings, and the live connection then adds nothing', async () => {
    expect(pushBehavior(ringPush('/partner-order/8'), true)).toEqual(loud);
    await ringNewOrder({ id: 8, code: '100008' }, 'ar', true);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('"صوت الإشعار" off: no tone, still shown', async () => {
    await ringNewOrder({ id: 9, code: '100009' }, 'en', false);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'New order', sound: undefined }) }),
    );
    expect(pushBehavior({ path: '/order/1' }, false)).toEqual({ ...loud, shouldPlaySound: false });
  });

  it('if the notification could not be made, the push for that order still rings', async () => {
    jest.mocked(Notifications.scheduleNotificationAsync).mockRejectedValueOnce(new Error('no permission'));
    await ringNewOrder({ id: 10, code: '100010' }, 'ar', true);
    expect(pushBehavior(ringPush('/partner-order/10'), true)).toEqual(loud);
  });

  it('other pushes are shown as before', () => {
    expect(pushBehavior({ path: '/order/1' }, true)).toEqual(loud);
    expect(pushBehavior(undefined, true)).toEqual(loud);
  });
});
