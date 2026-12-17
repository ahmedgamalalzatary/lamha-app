import type { ChildProcess } from 'node:child_process';

/** Stops the API and worker global-setup.ts started. */
export default async function teardown() {
  (globalThis as { __tawselaWorker?: ChildProcess }).__tawselaWorker?.kill();
  (globalThis as { __tawselaApi?: ChildProcess }).__tawselaApi?.kill();
}
