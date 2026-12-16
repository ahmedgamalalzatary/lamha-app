// تقرير الشكاوى والاقتراحات (B2, item 13; the owner's reference image): an admin with the key takes
// a ticket ("استلام"), then closes it ("تم"). Each ticket is timed: accept (sent → taken), resolve
// (taken → closed) and total (sent → closed), and each measure has a band of minutes the team aims
// for. Tickets closed before taking existed have no times ("قبل التتبع") and stay out of the numbers.
import type { ReportPeriod } from './report.js';
import type { TicketStatus, TicketType } from './support.js';

export const TICKET_MEASURES = ['accept', 'resolve', 'total'] as const;
export type TicketMeasure = (typeof TICKET_MEASURES)[number];

export const TICKET_MEASURE_LABELS: Record<TicketMeasure, string> = {
  accept: 'وقت القبول',
  resolve: 'وقت الحل من القبول',
  total: 'إجمالي الوقت',
};

export interface TicketBand {
  min: number;
  max: number;
}
export type TicketBands = Record<TicketMeasure, TicketBand>;

/** The reference image's bands, in minutes. */
export const DEFAULT_TICKET_BANDS: TicketBands = { accept: { min: 1, max: 5 }, resolve: { min: 3, max: 15 }, total: { min: 5, max: 20 } };

/** Each measure's scale (the sliders' ends), as in the reference. */
export const TICKET_BAND_SCALE: Record<TicketMeasure, number> = { accept: 60, resolve: 120, total: 180 };

/** The first measure whose band is not whole minutes from 0, the start before the end, within its scale. */
export function ticketBandsProblem(bands: TicketBands): TicketMeasure | null {
  return (
    TICKET_MEASURES.find((m) => {
      const { min, max } = bands[m];
      return !Number.isInteger(min) || !Number.isInteger(max) || min < 0 || min >= max || max > TICKET_BAND_SCALE[m];
    }) ?? null
  );
}

export const BAND_SIDES = ['below', 'within', 'above'] as const;
export type BandSide = (typeof BAND_SIDES)[number];

export const BAND_SIDE_LABELS: Record<BandSide, string> = { below: 'أقل من النطاق', within: 'ضمن النطاق', above: 'أعلى من النطاق' };

/** Below the band's start, within it (both ends included), or above its end. */
export const bandOf = (minutes: number, band: TicketBand): BandSide => (minutes < band.min ? 'below' : minutes > band.max ? 'above' : 'within');

export interface TicketTimes {
  accept: number | null;
  resolve: number | null;
  total: number | null;
  /** False for a ticket closed before taking existed ("قبل التتبع"). */
  tracked: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const minutesBetween = (a: string, b: string) => round2(Math.max(0, (Date.parse(b) - Date.parse(a)) / 60_000));

/** A ticket's minutes from its instants; none for the steps it has not reached. */
export function ticketTimes(t: { createdAt: string; takenAt: string | null; doneAt: string | null }): TicketTimes {
  if (t.takenAt === null && t.doneAt !== null) return { accept: null, resolve: null, total: null, tracked: false };
  return {
    accept: t.takenAt === null ? null : minutesBetween(t.createdAt, t.takenAt),
    resolve: t.takenAt !== null && t.doneAt !== null ? minutesBetween(t.takenAt, t.doneAt) : null,
    total: t.doneAt === null ? null : minutesBetween(t.createdAt, t.doneAt),
    tracked: true,
  };
}

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = { open: 'جديدة', taken: 'قيد المعالجة', done: 'تم الحل' };

/** A ticket as the report's table shows it. */
export interface TicketReportRow extends TicketTimes {
  id: number;
  type: TicketType;
  status: TicketStatus;
  text: string;
  items: string[];
  photos: string[];
  order: { id: number; code: string; store: string } | null;
  /** The customer or driver who sent it. */
  from: { id: number; name: string; phone: string; role: 'customer' | 'driver' };
  /** The admin who took it (or, before tracking, closed it). */
  handler: { id: number; name: string } | null;
  createdAt: string;
  takenAt: string | null;
  doneAt: string | null;
}

type Share = { count: number; percent: number };

/** GET /v1/admin/reports/tickets?from=&to= */
export interface TicketReport {
  days: ReportPeriod;
  bands: TicketBands;
  /** Counts by status; average minutes of the timed tickets (null when none). */
  overview: { count: number; open: number; taken: number; done: number; accept: number | null; resolve: number | null; total: number | null };
  /** Per measure, the timed tickets below, within and above its band. */
  compliance: Record<TicketMeasure, Record<BandSide, Share>>;
  /** Newest first. */
  rows: TicketReportRow[];
}

const average = (list: number[]) => (list.length ? round2(list.reduce((a, b) => a + b, 0) / list.length) : null);
const measured = (rows: TicketReportRow[], m: TicketMeasure) => rows.filter((r) => r.tracked && r[m] !== null).map((r) => r[m]!);

export function ticketReport(days: ReportPeriod, bands: TicketBands, rows: TicketReportRow[]): TicketReport {
  const compliance = Object.fromEntries(
    TICKET_MEASURES.map((m) => {
      const list = measured(rows, m);
      const shares = Object.fromEntries(
        BAND_SIDES.map((side) => {
          const count = list.filter((n) => bandOf(n, bands[m]) === side).length;
          return [side, { count, percent: list.length ? round2((count / list.length) * 100) : 0 }];
        }),
      ) as Record<BandSide, Share>;
      return [m, shares];
    }),
  ) as Record<TicketMeasure, Record<BandSide, Share>>;
  return {
    days,
    bands,
    overview: {
      count: rows.length,
      open: rows.filter((r) => r.status === 'open').length,
      taken: rows.filter((r) => r.status === 'taken').length,
      done: rows.filter((r) => r.status === 'done').length,
      accept: average(measured(rows, 'accept')),
      resolve: average(measured(rows, 'resolve')),
      total: average(measured(rows, 'total')),
    },
    compliance,
    rows: [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id),
  };
}

export interface TicketRowFilter {
  status?: TicketStatus;
  type?: TicketType;
  /** The handler's account id. */
  handler?: number;
  /** A click on a compliance block: the timed tickets on that side of the measure's band. */
  band?: { measure: TicketMeasure; side: BandSide };
}

export function filterTicketRows(rows: TicketReportRow[], bands: TicketBands, f: TicketRowFilter): TicketReportRow[] {
  return rows.filter((r) => {
    if (f.status && r.status !== f.status) return false;
    if (f.type && r.type !== f.type) return false;
    if (f.handler !== undefined && r.handler?.id !== f.handler) return false;
    if (f.band) {
      const minutes = r[f.band.measure];
      if (!r.tracked || minutes === null || bandOf(minutes, bands[f.band.measure]) !== f.band.side) return false;
    }
    return true;
  });
}
