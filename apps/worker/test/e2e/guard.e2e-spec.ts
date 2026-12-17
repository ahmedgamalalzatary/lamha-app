import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HttpAdapterHost, ModulesContainer, NestFactory } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { WorkerModule } from '../../src/worker.module.js';

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe('worker guard', () => {
  it('package.json has none of the API platform packages', () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of ['@nestjs/platform-express', '@nestjs/platform-socket.io', '@nestjs/websockets', '@nestjs/schedule']) {
      expect(all, name).not.toHaveProperty(name);
    }
  });

  it('builds the module with no HTTP adapter, no controllers and no gateway', async () => {
    const app = await NestFactory.createApplicationContext(WorkerModule, { logger: false });
    try {
      let adapter: unknown;
      try {
        adapter = app.get(HttpAdapterHost, { strict: false }).httpAdapter;
      } catch {
        adapter = undefined;
      }
      expect(Boolean(adapter)).toBe(false);
      const modules = [...app.get(ModulesContainer).values()];
      expect(modules.length).toBeGreaterThan(0);
      expect(modules.every((m) => m.controllers.size === 0)).toBe(true);
      const gateways = modules
        .flatMap((m) => [...m.providers.values()].map((p) => p.instance as unknown))
        .filter((i): i is object => !!i && typeof i === 'object')
        .filter((i) => Reflect.getMetadataKeys(i.constructor).some((k) => String(k).toLowerCase().includes('gateway')));
      expect(gateways).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
