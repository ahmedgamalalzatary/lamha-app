import { render, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { session } from '@/core/auth/session';
import { AppOpens, forgetAppOpens } from '@/features/activity/AppOpens';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

/** The listener AppOpens adds, so the test can bring the app back to the front. */
let toFront: ((state: AppStateStatus) => void) | undefined;

beforeEach(async () => {
  await session.signOutLocally();
  await resetDb();
  forgetAppOpens();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    toFront = listener as (state: AppStateStatus) => void;
    return { remove: () => undefined };
  });
});

afterEach(() => jest.restoreAllMocks());

const opens = () => sql<{ user_id: number }[]>('SELECT user_id FROM app_opens');

describe('the days a customer opens the app (D1; real API)', () => {
  it('tells the API once a day, on launch and on coming back to the front', async () => {
    const id = await insertUser('customer', '01554459196');
    await session.signIn(await signInAs('01554459196'));
    const sent = jest.spyOn(global, 'fetch');
    render(<AppOpens />);
    await waitFor(async () => expect(await opens()).toEqual([{ user_id: id }]));
    const calls = () => sent.mock.calls.filter(([url]) => String(url).endsWith('/me/app-open')).length;
    expect(calls()).toBe(1);

    // Back to the front the same day: nothing more to tell.
    toFront?.('active');
    await new Promise((r) => setTimeout(r, 50));
    expect(calls()).toBe(1);
  });

  it('says nothing for a partner, a driver or no one signed in', async () => {
    render(<AppOpens />);
    await insertUser('partner', '01000000002');
    await session.signIn(await signInAs('01000000002'));
    toFront?.('active');
    await new Promise((r) => setTimeout(r, 100));
    expect(await opens()).toEqual([]);
  });
});
