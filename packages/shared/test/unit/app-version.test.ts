import { describe, expect, it } from 'vitest';
import { policyProblem, readAppBuild, versionStatus } from '../../src/app-version.js';

const policy = { minBuild: 10, latestBuild: 14 };

describe('the app version check (L13)', () => {
  it('below the lowest is blocked, below the latest is told to update, else fine', () => {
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

  it('a policy in code has whole builds from 1 and the latest never below the lowest', () => {
    const ios = { minBuild: 1, latestBuild: 1 };
    expect(policyProblem({ android: policy, ios })).toBeNull();
    expect(policyProblem({ android: { minBuild: 10, latestBuild: 9 }, ios })).toMatch(/android/);
    expect(policyProblem({ android: policy, ios: { minBuild: 0, latestBuild: 1 } })).toMatch(/ios/);
  });
});
