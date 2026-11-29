import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { cookieJar, withCookieJar } from './utils/cookies';

// Node's fetch keeps no cookies; the dashboard's session cookie needs a browser's jar.
globalThis.fetch = withCookieJar(globalThis.fetch);

// Pages wait on the real API (a sign-in hashes, then may end the session again). findBy… gives up
// after 1 s by default, which a busy machine can pass: give it 5 s. A passing find still returns at once.
configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  cookieJar.clear();
});
