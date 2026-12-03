import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../core/config/env.js';
import { CatalogRepository } from './catalog.repository.js';

/** How often the waiting search words are written. */
const FLUSH_MS = 5_000;
const BATCH = 200;

/**
 * The search words for "الفيوم بتطلب إيه النهارده" (L1 #4), written in batches (load test F7,
 * 2026-12-03: one insert per search was the most frequent small write at peak): every 5 s, or at
 * once past 200 words, and what is left when the API stops. A crash loses at most those seconds of
 * words. A failed write is logged and those words are dropped; nobody's search fails for it.
 * Writes run one after another; `flush` also waits for one still running. Tests, which read right
 * after they search, write each word at once.
 */
@Injectable()
export class SearchLogBuffer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SearchLogBuffer.name);
  private readonly max: number;
  private terms: string[] = [];
  private writing: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly catalog: CatalogRepository,
    config: ConfigService<Env, true>,
  ) {
    this.max = config.get('NODE_ENV', { infer: true }) === 'test' ? 1 : BATCH;
  }

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  add(term: string): void {
    this.terms.push(term);
    if (this.terms.length >= this.max) void this.flush();
  }

  flush(): Promise<void> {
    const terms = this.terms;
    this.terms = [];
    if (terms.length) {
      this.writing = this.writing.then(() =>
        this.catalog.logSearches(terms).catch((err: unknown) => this.logger.warn(`Search words not saved (${terms.length}): ${String(err)}`)),
      );
    }
    return this.writing;
  }
}
