import { Injectable } from '@nestjs/common';
import { CRASH_REPORTS_PAGE_SIZE, type CrashReport, type CrashReportPage } from '@tawsela/shared';
import { desc, eq, lt } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { users } from '../users/users.schema.js';
import type { CrashReportDto } from './dto/crash-reports.dto.js';
import { crashReports } from './crash-reports.schema.js';

/** تقارير الأعطال (owner 2026-11-30): the app sends, admins read; RetentionService deletes after 90 days. */
@Injectable()
export class CrashReportsService {
  constructor(@InjectDb() private readonly db: Db) {}

  async record(input: CrashReportDto, userId: number | undefined): Promise<void> {
    await this.db.insert(crashReports).values({
      userId: userId ?? null,
      name: input.name,
      message: input.message,
      stack: input.stack ?? null,
      componentStack: input.componentStack ?? null,
      screen: input.screen ?? null,
      fatal: input.fatal,
      platform: input.platform,
      build: input.build,
      version: input.version ?? null,
      happenedAt: new Date(input.happenedAt),
      // A plain object for the JSON column, not the validated DTO instance.
      device: { ...input.device },
      receivedAt: new Date(),
    });
  }

  /** Newest first; `before` continues from an earlier page. */
  async list(before?: number): Promise<CrashReportPage> {
    const rows = await this.db
      .select({ report: crashReports, firstName: users.firstName, lastName: users.lastName, phone: users.phone })
      .from(crashReports)
      .leftJoin(users, eq(users.id, crashReports.userId))
      .where(before === undefined ? undefined : lt(crashReports.id, before))
      .orderBy(desc(crashReports.id))
      .limit(CRASH_REPORTS_PAGE_SIZE + 1);
    const page = rows.slice(0, CRASH_REPORTS_PAGE_SIZE);
    return {
      reports: page.map(({ report: r, firstName, lastName, phone }): CrashReport => ({
        id: r.id,
        user: r.userId === null ? null : { id: r.userId, name: `${firstName ?? ''} ${lastName ?? ''}`.trim(), phone: phone ?? '' },
        name: r.name,
        message: r.message,
        ...(r.stack === null ? {} : { stack: r.stack }),
        ...(r.componentStack === null ? {} : { componentStack: r.componentStack }),
        ...(r.screen === null ? {} : { screen: r.screen }),
        fatal: r.fatal,
        platform: r.platform,
        build: r.build,
        ...(r.version === null ? {} : { version: r.version }),
        happenedAt: r.happenedAt.toISOString(),
        device: r.device,
        receivedAt: r.receivedAt.toISOString(),
      })),
      next: rows.length > CRASH_REPORTS_PAGE_SIZE ? page.at(-1)!.report.id : null,
    };
  }
}
