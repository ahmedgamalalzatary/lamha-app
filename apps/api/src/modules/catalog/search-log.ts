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
 * One write at a time: a flush while one runs starts nothing, and those words go with the next
 * (stress re-test, 2026-12-03: queued writes each waited for a connection and trending, which waited
 * for them, timed out). In production a search never waits for the database; tests, which read
 * right after they search, write each word at once and wait for it.
 */
@Injectable()
export class SearchLogBuffer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SearchLogBuffer.name);
  private readonly max: number;
  private terms: string[] = [];
  private writing: Promise<void> | null = null;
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
    await this.writing;
    await this.flush();
  }

  /** Resolves at once in production; in tests once the word is written. */
  add(term: string): Promise<void> {
    this.terms.push(term);
    if (this.terms.length < this.max) return Promise.resolve();
    if (this.max === 1) return this.drain();
    void this.flush();
    return Promise.resolve();
  }

  /** Tests: until every waiting word is written, after any write still running. */
  private async drain(): Promise<void> {
    while (this.writing || this.terms.length) await this.flush();
  }

  /** Writes the waiting words, unless a write is running (then they wait for the next flush). */
  flush(): Promise<void> {
    if (this.writing) return this.writing;
    if (!this.terms.length) return Promise.resolve();
    const terms = this.terms;
    this.terms = [];
    this.writing = this.catalog
      .logSearches(terms)
      .catch((err: unknown) => this.logger.warn(`Search words not saved (${terms.length}): ${String(err)}`))
      .finally(() => (this.writing = null));
    return this.writing;
  }
}
