import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { activeCount } from '../core/promo';
import { countUnreadCuratorReports } from '../data/curatorReportViews';
import { reportIndex } from '../data/dashboard';
import { hasActiveCuratorClients } from '../data/cloud';
import { SELF_ID, useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Row } from './kit';
import { useTheme } from './theme';
import { openWorkspaceFrom } from './motion';
import { coachSwitchColors } from './palette';

type ShortcutResult = { owner: string; hasClients: boolean; unread?: number | 'unavailable' };
const ShortcutContext = createContext<ShortcutResult | undefined>(undefined);

/** Scoped to the signed-in account by CoachReplyScope; stays mounted across both diary modes. */
export function DayCuratorShortcutProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { session } = useStore();
  const owner = session.mode === 'cloud' && session.role === 'client' ? session.userId : undefined;
  const [result, setResult] = useState<ShortcutResult>();

  useEffect(() => {
    if (!owner || !enabled) return;
    const controller = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const hasClients = await hasActiveCuratorClients(owner, controller.signal);
        if (controller.signal.aborted) return;
        if (!hasClients) {
          setResult({ owner, hasClients: false });
          return;
        }
        setResult(current => current?.owner === owner && current.hasClients ? current : { owner, hasClients: true });
        try {
          const clients = await reportIndex();
          if (controller.signal.aborted) return;
          const unread = await countUnreadCuratorReports(owner, clients);
          if (!controller.signal.aborted) setResult(old => old?.owner === owner && old.hasClients && old.unread === unread ? old : { owner, hasClients: true, unread });
        } catch {
          if (!controller.signal.aborted) setResult({ owner, hasClients: true, unread: 'unavailable' });
        }
      } catch {
        if (!controller.signal.aborted) setResult(current => current?.owner === owner && current.hasClients
          ? { owner, hasClients: true, unread: 'unavailable' }
          : { owner, hasClients: false });
      } finally {
        pending = false;
      }
    };
    void refresh();
    const focus = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 60_000);
    return () => { controller.abort(); focus.remove(); clearInterval(interval); };
  }, [owner, enabled]);

  return <ShortcutContext.Provider value={result?.owner === owner ? result : undefined}>
    {children}
  </ShortcutContext.Provider>;
}

export function DayCuratorShortcut({compact=false}: {compact?:boolean}) {
  const { session, data, setRole } = useStore();
  const { tx } = useI18n();
  const t = useTheme();
  const owner = session.mode === 'cloud' && session.role === 'client' ? session.userId : undefined;
  const result = useContext(ShortcutContext);
  const account = data.curatorAccount;
  const hasClients = owner
    ? result?.owner === owner && result.hasClients
    : session.mode === 'demo' ? !!account && activeCount(account) > 0
      : session.mode === 'local' && !!account && data.curator?.code === account.code &&
        account.referrals.some(r => r.id === SELF_ID && r.status === 'active');
  if (!hasClients || session.role !== 'client') return null;

  const unread = owner ? result?.unread : 0;
  const badge = unread === 'unavailable' ? '—' : unread ?? '…';
  const title = tx.profile.curatorShortcut;
  if (compact) return <View style={{flexBasis:0,flexGrow:1,minWidth:0,marginTop:4}}>
    <Btn small title={`${title} (${badge})`} onPress={() => openWorkspaceFrom('dayCuratorShortcut', () => setRole('curator'))}
      testID="dayCuratorShortcut" style={{flex:1,minHeight:38,paddingVertical:4,paddingHorizontal:6,...coachSwitchColors(t.dark)}} />
  </View>;
  return (
    <Row style={{ marginBottom: 12 }}>
      <Btn small title={`${title} (${badge})`} onPress={() => openWorkspaceFrom('dayCuratorShortcut', () => setRole('curator'))} testID="dayCuratorShortcut"
        style={{ minHeight: 44, flexShrink: 1, maxWidth: '100%', ...coachSwitchColors(t.dark) }} />
    </Row>
  );
}
