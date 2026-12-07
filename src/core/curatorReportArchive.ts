import type { ISODate } from './dates';

/** Group only reviewed reports by diary month, with newest months and dates first. */
export function curatorReportMonths<T extends { date: ISODate; sentAt: number }>(reports: readonly T[]): { month: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const report of reports) {
    const month = report.date.slice(0, 7);
    const group = groups.get(month);
    if (group) group.push(report);
    else groups.set(month, [report]);
  }
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a))
    .map(([month, items]) => ({ month, items: items.sort((a, b) => b.date.localeCompare(a.date) || b.sentAt - a.sentAt) }));
}
