import { boolean, datetime, index, int, json, mysqlEnum, mysqlTable, primaryKey, timestamp, varchar } from 'drizzle-orm/mysql-core';

/** One unit of background work. Progress is read by the dashboard through ref_type/ref_id. */
export const jobs = mysqlTable(
  'jobs',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    /** A JobTypes key: 'campaign' | 'outreach'. */
    type: varchar('type', { length: 40 }).notNull(),
    status: mysqlEnum('status', ['queued', 'running', 'done', 'failed']).notNull().default('queued'),
    /** 'campaign' | 'outreach_send': the row this job belongs to. */
    refType: varchar('ref_type', { length: 30 }),
    refId: int('ref_id', { unsigned: true }),
    /** What every chunk shares (texts, path, ids). */
    payload: json('payload').notNull(),
    totalChunks: int('total_chunks', { unsigned: true }).notNull(),
    doneChunks: int('done_chunks', { unsigned: true }).notNull().default(0),
    totalItems: int('total_items', { unsigned: true }).notNull(),
    doneItems: int('done_items', { unsigned: true }).notNull().default(0),
    attempts: int('attempts', { unsigned: true }).notNull().default(0),
    maxAttempts: int('max_attempts', { unsigned: true }).notNull().default(5),
    /** Set by the enqueuer (now); backoff moves it. */
    runAfter: datetime('run_after', { fsp: 3 }).notNull(),
    lockedBy: varchar('locked_by', { length: 64 }),
    lockedUntil: datetime('locked_until', { fsp: 3 }),
    lastError: varchar('last_error', { length: 1000 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    startedAt: datetime('started_at', { fsp: 3 }),
    finishedAt: datetime('finished_at', { fsp: 3 }),
    updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
  },
  (t) => [index('jobs_claim_idx').on(t.status, t.runAfter, t.id), index('jobs_ref_idx').on(t.refType, t.refId)],
);

/** The frozen work of a job, up to CHUNK items each, done in order. */
export const jobChunks = mysqlTable(
  'job_chunks',
  {
    jobId: int('job_id', { unsigned: true })
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    seq: int('seq', { unsigned: true }).notNull(),
    items: json('items').notNull(),
    done: boolean('done').notNull().default(false),
    doneAt: datetime('done_at', { fsp: 3 }),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.seq] })],
);
