import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { WorkerModule } from './worker.module.js';

async function bootstrap() {
  // An application context, not an HTTP app: no port, no adapter, no socket server.
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  // Windows cannot deliver SIGTERM to a child process, so the worker's e2e sends this message; it
  // closes through the same path the SIGTERM/SIGINT hooks use.
  if (process.send) {
    process.on('message', (message: unknown) => {
      if (message !== 'shutdown') return;
      void app.close().finally(() => process.disconnect?.());
    });
  }
}
await bootstrap();
