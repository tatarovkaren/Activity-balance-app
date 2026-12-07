import AsyncStorage from '@react-native-async-storage/async-storage';
import { isISODate } from '../core/dates';
import type { DayMap } from '../core/types';

export interface CuratorReportVersion {
  id: string;
  date: string;
  sentAt: number;
}

export const curatorReportVersion = ({ id, date, sentAt }: CuratorReportVersion): string =>
  `${id}:${date}:${sentAt}`;

function reportViewKey(owner: string, client: string, date: string, sentAt?: number) {
  if (!isISODate(date) || sentAt == null || !Number.isFinite(sentAt) || sentAt <= 0) return;
  return `curatorReportView:${owner}:${curatorReportVersion({ id: client, date, sentAt })}`;
}

export async function viewedCuratorReportVersions(owner: string, reports: readonly CuratorReportVersion[]) {
  const byKey = new Map<string, string>();
  for (const report of reports) {
    const key = reportViewKey(owner, report.id, report.date, report.sentAt);
    if (key) byKey.set(key, curatorReportVersion(report));
  }
  const viewed = new Set<string>();
  if (!byKey.size) return viewed;
  const hits = await AsyncStorage.multiGet([...byKey.keys()]);
  for (const [key, value] of hits) {
    const version = byKey.get(key);
    if (value != null && version) viewed.add(version);
  }
  return viewed;
}

export async function countUnreadCuratorReports(
  owner: string,
  clients: readonly { client_id: string; days: DayMap }[],
) {
  const reports = clients.flatMap(({ client_id, days }) =>
    Object.entries(days).flatMap(([date, entry]) => {
      const sentAt = entry.reportSentAt;
      return sentAt != null && reportViewKey(owner, client_id, date, sentAt) ? [{ id: client_id, date, sentAt }] : [];
    }),
  );
  const viewed = await viewedCuratorReportVersions(owner, reports);
  return reports.filter(report => !viewed.has(curatorReportVersion(report))).length;
}

export async function markCuratorReportViewed(owner: string, client: string, date: string, sentAt?: number) {
  const key = reportViewKey(owner, client, date, sentAt);
  if (key) await AsyncStorage.setItem(key, '1');
}
