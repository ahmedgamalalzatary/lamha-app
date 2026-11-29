import { Injectable } from '@nestjs/common';
import { policyProblem, type VersionPolicy } from '@tawsela/shared';
import { APP_VERSION_POLICY } from './app-version.policy.js';

/** The app version policy (L13): from the code (app-version.policy.ts); a bad one stops the API at boot. */
@Injectable()
export class AppVersionService {
  constructor() {
    const problem = policyProblem(APP_VERSION_POLICY);
    if (problem) throw new Error(`APP_VERSION_POLICY: ${problem}`);
  }

  policy(): VersionPolicy {
    return APP_VERSION_POLICY;
  }
}
