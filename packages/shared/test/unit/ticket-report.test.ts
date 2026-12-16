import { describe, expect, it } from 'vitest';
import {
  bandOf,
  DEFAULT_TICKET_BANDS,
  filterTicketRows,
  type TicketReportRow,
  ticketBandsProblem,
  ticketReport,
  ticketTimes,
} from '../../src/ticket-report.js';
import { isPermissionKey, normalizePermissions } from '../../src/permissions.js';

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 10, 0) + minutes * 60_000).toISOString();

function row(id: number, created: number, taken: number | null, done: number | null, extra: Partial<TicketReportRow> = {}): TicketReportRow {
  const times = ticketTimes({ createdAt: at(created), takenAt: taken === null ? null : at(taken), doneAt: done === null ? null : at(done) });
  return {
    id,
    type: 'complaint',
    status: done !== null ? 'done' : taken !== null ? 'taken' : 'open',
    text: 'x',
    items: [],
    photos: [],
    order: null,
    from: { id: 1, name: 'منى', phone: '01554459196', role: 'customer' },
    handler: taken !== null || done !== null ? { id: 9, name: 'أماني' } : null,
    createdAt: at(created),
    takenAt: taken === null ? null : at(taken),
    doneAt: done === null ? null : at(done),
    ...times,
    ...extra,
  };
}

describe('the tickets report (B2, item 13)', () => {
  it('starts with the bands of the reference: accept 1–5, resolve 3–15, total 5–20 minutes', () => {
    expect(DEFAULT_TICKET_BANDS).toEqual({ accept: { min: 1, max: 5 }, resolve: { min: 3, max: 15 }, total: { min: 5, max: 20 } });
  });

  it('takes whole minutes, the start before the end, within each measure\'s scale', () => {
    expect(ticketBandsProblem(DEFAULT_TICKET_BANDS)).toBeNull();
    expect(ticketBandsProblem({ ...DEFAULT_TICKET_BANDS, accept: { min: 5, max: 5 } })).toBe('accept');
    expect(ticketBandsProblem({ ...DEFAULT_TICKET_BANDS, resolve: { min: 0, max: 121 } })).toBe('resolve');
    expect(ticketBandsProblem({ ...DEFAULT_TICKET_BANDS, total: { min: 1.5, max: 20 } })).toBe('total');
    expect(ticketBandsProblem({ ...DEFAULT_TICKET_BANDS, accept: { min: -1, max: 5 } })).toBe('accept');
  });

  it('puts minutes below, within (both ends included) or above a band', () => {
    const band = { min: 1, max: 5 };
    expect(bandOf(0.4, band)).toBe('below');
    expect(bandOf(1, band)).toBe('within');
    expect(bandOf(5, band)).toBe('within');
    expect(bandOf(5.01, band)).toBe('above');
  });

  it('times a ticket: created → taken, taken → closed, created → closed; none for steps not reached', () => {
    expect(ticketTimes({ createdAt: at(0), takenAt: at(2), doneAt: at(12.5) })).toEqual({ accept: 2, resolve: 10.5, total: 12.5, tracked: true });
    expect(ticketTimes({ createdAt: at(0), takenAt: at(3), doneAt: null })).toEqual({ accept: 3, resolve: null, total: null, tracked: true });
    expect(ticketTimes({ createdAt: at(0), takenAt: null, doneAt: null })).toEqual({ accept: null, resolve: null, total: null, tracked: true });
    // Closed before taking existed: no times at all, and marked so.
    expect(ticketTimes({ createdAt: at(0), takenAt: null, doneAt: at(30) })).toEqual({ accept: null, resolve: null, total: null, tracked: false });
  });

  it('counts the statuses, averages only the timed tickets, and splits each measure by its band', () => {
    const rows = [
      row(1, 0, 0.5, 2), // accept 0.5 below, resolve 1.5 below, total 2 below
      row(2, 0, 3, 13), // accept 3 within, resolve 10 within, total 13 within
      row(3, 0, 8, 38), // accept 8 above, resolve 30 above, total 38 above
      row(4, 0, 2, null), // accept 2 within, still open with its handler
      row(5, 0, null, null), // new
      row(6, 0, null, 500), // before tracking: closed, no times
    ];
    const report = ticketReport({ from: '2026-12-01', to: '2026-12-01' }, DEFAULT_TICKET_BANDS, rows);
    expect(report.overview).toEqual({ count: 6, open: 1, taken: 1, done: 4, accept: 3.38, resolve: 13.83, total: 17.67 });
    expect(report.compliance.accept).toEqual({ below: { count: 1, percent: 25 }, within: { count: 2, percent: 50 }, above: { count: 1, percent: 25 } });
    expect(report.compliance.total).toEqual({ below: { count: 1, percent: 33.33 }, within: { count: 1, percent: 33.33 }, above: { count: 1, percent: 33.33 } });
    expect(report.rows.map((r) => r.id)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('an empty period has no averages and no percentages', () => {
    const report = ticketReport({ from: '2026-12-01', to: '2026-12-01' }, DEFAULT_TICKET_BANDS, []);
    expect(report.overview).toEqual({ count: 0, open: 0, taken: 0, done: 0, accept: null, resolve: null, total: null });
    expect(report.compliance.resolve.within).toEqual({ count: 0, percent: 0 });
  });

  it("filters the table by status, type, handler, and a band's side (a click on its block)", () => {
    const rows = [row(1, 0, 0.5, 2), row(2, 0, 3, 13, { type: 'suggestion' }), row(3, 0, 8, 38, { handler: { id: 7, name: 'مازن' } }), row(5, 0, null, null)];
    const ids = (f: Parameters<typeof filterTicketRows>[2]) => filterTicketRows(rows, DEFAULT_TICKET_BANDS, f).map((r) => r.id);
    expect(ids({})).toEqual([1, 2, 3, 5]);
    expect(ids({ status: 'open' })).toEqual([5]);
    expect(ids({ type: 'suggestion' })).toEqual([2]);
    expect(ids({ handler: 7 })).toEqual([3]);
    expect(ids({ band: { measure: 'accept', side: 'above' } })).toEqual([3]);
    expect(ids({ band: { measure: 'resolve', side: 'below' }, status: 'done' })).toEqual([1]);
  });

  it('has its keys: taking a ticket, the report, and its bands', () => {
    for (const key of ['tickets.take', 'reports.tickets', 'reports.tickets.bands']) expect(isPermissionKey(key)).toBe(true);
    expect(normalizePermissions(['tickets.take'])).toEqual(['tickets.read', 'tickets.take']);
    expect(normalizePermissions(['reports.tickets.bands'])).toEqual(['reports.tickets', 'reports.tickets.bands']);
  });
});
