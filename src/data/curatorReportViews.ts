import AsyncStorage from '@react-native-async-storage/async-storage';
import { isISODate } from '../core/dates';
import type { DayMap } from '../core/types';

function reportViewKey(owner: string, client: string, date: string, sentAt?: number) {
  if (!isISODate(date) || sentAt == null || !Number.isFinite(sentAt) || sentAt <= 0) return;
  return `curatorReportView:${owner}:${client}:${date}:${sentAt}`;
}

export async function countUnreadCuratorReports(
  owner: string,
  clients: readonly { client_id: string; days: DayMap }[],
) {
  const keys = clients.flatMap(({ client_id, days }) =>
    Object.entries(days).flatMap(([date, entry]) => {
      const key = reportViewKey(owner, client_id, date, entry.reportSentAt);
      return key ? [key] : [];
    }),
  );
  if (!keys.length) return 0;
  const views = await AsyncStorage.multiGet(keys);
  return views.filter(([, viewed]) => viewed == null).length;
}

export async function markCuratorReportViewed(owner: string, client: string, date: string, sentAt?: number) {
  const key = reportViewKey(owner, client, date, sentAt);
  if (key) await AsyncStorage.setItem(key, '1');
}
