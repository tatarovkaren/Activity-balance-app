import type { DayMap, Profile } from '../core/types';
import { curatorClients, supabase } from './cloud';

export type DashboardClient = { id: string; name: string; profile: Profile; days: DayMap; tag: string; full: boolean };
type Row = { client_id: string; tag: string; name?: string; profile?: Profile; days?: DayMap };

export function mergeDashboard(previous: DashboardClient[], rows: Row[], selected: string | null) {
  const old = new Map(previous.map(c => [c.id, c]));
  const result = rows.map(row => {
    const prior = old.get(row.client_id);
    const full = row.client_id === selected;
    if (!row.days) {
      if (!prior || prior.tag !== row.tag || prior.full !== full) throw Error('Incomplete dashboard');
      return prior;
    }
    if (!row.profile || !row.name || !row.tag) throw Error('Invalid dashboard');
    return { id: row.client_id, name: row.name, profile: row.profile, days: row.days, tag: row.tag, full };
  });
  return result.length === previous.length && result.every((c, i) => c === previous[i]) ? previous : result;
}

export async function refreshDashboard(previous: DashboardClient[], selected: string | null) {
  const sb = supabase();
  if (!sb) throw Error('No server');
  const known = Object.fromEntries(previous.filter(c => c.tag).map(c => [c.id,c.tag]));
  const { data, error } = await sb.rpc('curator_dashboard_delta', { known, selected });
  if (error?.code === 'PGRST202') return (await curatorClients(null)).map(c => ({
    id: c.client_id, name:c.name, profile:c.profile, days:c.days, tag:'', full:true,
  }));
  if (error) throw error;
  return mergeDashboard(previous, data, selected);
}

export async function reportIndex(): Promise<{client_id: string; days: DayMap}[]> {
  const sb = supabase();
  if (!sb) throw Error('No server');
  const { data, error } = await sb.rpc('curator_report_index');
  if (error?.code === 'PGRST202') return curatorClients(null);
  if (error) throw error;
  return data;
}
