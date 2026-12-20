import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Env } from './config/env.js';

type NodeEnv = Env['NODE_ENV'];

interface LoggedRequest {
  id: unknown;
  method: string;
  url: string;
  headers: Record<string, unknown>;
  raw?: { ip?: string };
}

/**
 * pino-http's options. Each request's line keeps only what finds it again: method, address, the
 * client's address (behind nginx, TRUST_PROXY), the app build and platform, the status and the time
 * (load test F12, 2026-12-03: whole headers made 1.5 KB a line, and Docker kept 5 minutes of a peak).
 * No header is kept, so the token, cookies and the driver's spot never reach the logs; a private
 * photo link's signature (/v1/files/requests/...?sig=) is blanked, as it opens the photo until it ends.
 */
/** The query's name for the signature, read as the server reads it: `%73ig` is sig too. */
function isSig(name: string): boolean {
  try {
    return decodeURIComponent(name) === 'sig';
  } catch {
    return false;
  }
}

function redactSignature(url: string): string {
  const at = url.indexOf('?');
  if (at < 0) return url;
  const query = url
    .slice(at + 1)
    .split('&')
    .map((part) => {
      const eq = part.indexOf('=');
      return eq >= 0 && isSig(part.slice(0, eq)) ? `${part.slice(0, eq)}=[redacted]` : part;
    })
    .join('&');
  return `${url.slice(0, at)}?${query}`;
}

export function httpLogOptions(env: NodeEnv) {
  return {
    level: env === 'test' ? 'silent' : env === 'production' ? 'info' : 'debug',
    // pino-pretty is a dev dependency, so only development uses it.
    transport: env === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
    serializers: {
      req: (req: LoggedRequest) => ({
        id: req.id,
        method: req.method,
        url: redactSignature(req.url),
        ip: req.raw?.ip,
        build: req.headers['x-app-build'],
        platform: req.headers['x-app-platform'],
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
    // The account that sent it, by number [Owner, 2026-12-20], so a person's requests can be found and counted.
    // pino-http asks again when the answer goes out, by when the sign-in check has set req.user.
    customProps: (req: { user?: { id: number } }) => (req.user ? { user: req.user.id } : {}),
  };
}

/** A wait past this, for 1 in 100 of the event loop's turns, is logged as a warning. */
const SLOW_LAG_MS = 200;
const REPORT_MS = 60_000;

const toMs = (ns: number) => Math.round(ns / 1e6);
const toMB = (bytes: number) => Math.round(bytes / 1048576);

/** One minute of the event loop's lag (ms) and the process's memory (MB). */
export function runtimeReport(lag: { percentile(p: number): number; max: number }, memory: { rss: number; heapUsed: number }) {
  const lagP99 = toMs(lag.percentile(99));
  return { lagP50: toMs(lag.percentile(50)), lagP99, lagMax: toMs(lag.max), rssMB: toMB(memory.rss), heapMB: toMB(memory.heapUsed), slow: lagP99 > SLOW_LAG_MS };
}

/**
 * Load test F13: once a minute, a "runtime" log line with how long requests waited for the one Node
 * thread (event loop lag) and the memory, a warning when it was slow. `docker logs tawsela-api | grep
 * runtime` shows the API struggling before customers say so. Off in tests.
 */
@Injectable()
export class RuntimeMonitor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('runtime');
  private readonly lag = monitorEventLoopDelay({ resolution: 20 });
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly config: ConfigService<Env, true>) {}

  onModuleInit(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.lag.enable();
    this.timer = setInterval(() => this.report(), REPORT_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
    this.lag.disable();
  }

  private report(): void {
    const report = runtimeReport(this.lag, process.memoryUsage());
    this.lag.reset();
    const line = `runtime lag p50 ${report.lagP50} ms, p99 ${report.lagP99} ms, max ${report.lagMax} ms; memory ${report.rssMB} MB (heap ${report.heapMB} MB)`;
    if (report.slow) this.logger.warn(line);
    else this.logger.log(line);
  }
}
