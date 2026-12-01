const ONE_DAY = 86400000;
export const MAX_FATSECRET_DAYS = 93;

function epoch(day: unknown) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
  const time = Date.parse(day);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? time : NaN;
}

export function fatSecretPeriod(from: unknown, to: unknown, today: string) {
  const start = epoch(from), end = epoch(to);
  if (!(start >= 0 && end >= start && end <= epoch(today) && (end - start) / ONE_DAY < MAX_FATSECRET_DAYS)) {
    throw new Error('invalid_period');
  }
  const cursor = new Date(start);
  cursor.setUTCDate(1);
  const months: string[] = [];
  while (cursor.getTime() <= end) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return { from: from as string, to: to as string, months };
}
