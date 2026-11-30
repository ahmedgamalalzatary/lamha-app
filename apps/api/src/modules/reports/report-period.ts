import { HttpStatus } from '@nestjs/common';
import { cairoDay, cairoDayRange, DEFAULT_REPORT_PRESET, periodProblem, presetPeriod, type ReportPeriod } from '@tawsela/shared';
import { and, type Column, gte, lt, type SQL } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';

/** A report's Cairo days and the instants they run between: `from` included, `to` not. */
export interface ReportRange {
  days: ReportPeriod;
  from: Date;
  to: Date;
}

/**
 * D0: the days a report asks for (`?from=&to=`, "YYYY-MM-DD" in Cairo), or the last 30 days ending
 * today when it sends neither.
 */
export function reportPeriod(query: { from?: unknown; to?: unknown }, now: Date = new Date()): ReportRange {
  const today = cairoDay(now);
  const none = query.from === undefined && query.to === undefined;
  const days = none ? presetPeriod(DEFAULT_REPORT_PRESET, today) : { from: String(query.from ?? ''), to: String(query.to ?? '') };
  if (periodProblem(days, today)) {
    throw new ApiException(HttpStatus.BAD_REQUEST, 'REPORT_PERIOD', 'from and to must be real days YYYY-MM-DD, from first, not after today, a year at most');
  }
  return { days, ...cairoDayRange(days.from, days.to) };
}

/** `column` falls in the period: at or after its first midnight, before the midnight after its last day. */
export const inPeriod = (column: Column, range: Pick<ReportRange, 'from' | 'to'>): SQL => and(gte(column, range.from), lt(column, range.to))!;
