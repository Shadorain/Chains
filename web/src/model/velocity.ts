// Velocity (#107): what the Capacity tab's velocity section shows, from each sprint's totals as the server sends them
// (planned, available after OOO per #106, completed). Pure, so the numbers are tested without a page.

export interface SprintTotals { name: string; start: string; end: string; totals: { planned_sp: number; available_sp: number; completed_sp: number } }

/** Sprints the chart shows at most; the average looks at the last AVG_OF. */
export const CHART_SPRINTS = 8, AVG_OF = 3;

export interface Velocity<S extends SprintTotals> {
  /** The ended sprints the chart shows, oldest first (up to CHART_SPRINTS). */
  shown: S[];
  /** Average completed SP of the last AVG_OF ended sprints; null with none. */
  average: number | null;
  /** Completed ÷ available SP over those sprints; null when nothing was available. */
  ratio: number | null;
  /** How many sprints the average is over (fewer than AVG_OF early on). */
  over: number;
  /** The first sprint that hasn't ended: the one to plan against the average. */
  next: S | null;
}

/** One decimal at most: 47.666… → 47.7, 48 → 48. */
export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Velocity over `sprints` (in date order) as of `today` (YYYY-MM-DD). A sprint counts once it has ended. */
export function velocity<S extends SprintTotals>(sprints: readonly S[], today: string): Velocity<S> {
  const ended = sprints.filter(s => s.end < today), last = ended.slice(-AVG_OF);
  const done = last.reduce((n, s) => n + s.totals.completed_sp, 0), avail = last.reduce((n, s) => n + s.totals.available_sp, 0);
  return {
    shown: ended.slice(-CHART_SPRINTS),
    average: last.length ? round1(done / last.length) : null,
    ratio: avail > 0 ? done / avail : null,
    over: last.length,
    next: sprints.find(s => s.end >= today) ?? null,
  };
}

/** A round step for the chart's scale: 1, 2 or 5 times a power of ten, giving about `lines` gridlines up to `max`. */
export function niceStep(max: number, lines = 4): number {
  if (max <= 0) return 1;
  const raw = max / lines, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
