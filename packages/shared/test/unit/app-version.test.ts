import { describe, expect, it } from 'vitest';
import { appVersionProblem, readAppBuild, versionStatus } from '../../src/app-version.js';

const policy = { minBuild: 10, latestBuild: 14, storeUrl: 'https://play.google.com/store/apps/details?id=com.wassal.app' };

describe('the app version check (L13)', () => {
  it('below the minimum is blocked, below the latest asks to update, else fine', () => {
    expect(versionStatus(9, policy)).toBe('blocked');
    expect(versionStatus(10, policy)).toBe('update');
    expect(versionStatus(13, policy)).toBe('update');
    expect(versionStatus(14, policy)).toBe('ok');
    expect(versionStatus(20, policy)).toBe('ok');
  });

  it('reads the build header only when it is a whole number from 1', () => {
    expect(readAppBuild('12')).toBe(12);
    expect(readAppBuild(undefined)).toBeNull();
    expect(readAppBuild('')).toBeNull();
    expect(readAppBuild('1.2')).toBeNull();
    expect(readAppBuild('0')).toBeNull();
    expect(readAppBuild('abc')).toBeNull();
  });

  it('the latest is never below the minimum, and a link is needed once anyone is asked to update', () => {
    expect(appVersionProblem(policy)).toBeNull();
    expect(appVersionProblem({ ...policy, latestBuild: 9 })).toBe('order');
    expect(appVersionProblem({ minBuild: 1, latestBuild: 1, storeUrl: '' })).toBeNull();
    expect(appVersionProblem({ ...policy, storeUrl: '' })).toBe('link');
    expect(appVersionProblem({ ...policy, storeUrl: 'ftp://x' })).toBe('link');
  });
});
