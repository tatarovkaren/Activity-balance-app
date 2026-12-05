import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import { load, save } from '../data/storage';
import { useStore } from '../data/store';
import { seenReplyIds, unreadReplyGroups } from '../data/coachReplyInbox';
import type { DayComment } from '../data/cloud';
import { useI18n } from '../i18n';
import { Card, Row, T } from './kit';
import { coachSwitchColors } from './palette';
import { useTheme } from './theme';

const NONE: DayComment[] = [];
const Ctx = createContext<{
  replies: readonly DayComment[];
  groups: ReturnType<typeof unreadReplyGroups>;
  target?: ISODate;
  selectTarget: (date: ISODate) => void;
  clearTarget: () => void;
  markRead: (ids: string[]) => boolean;
} | null>(null);

export function CoachReplyScope({ children }: { children: React.ReactNode }) {
  const { data, session } = useStore();
  const { lang } = useI18n();
  const key = session.mode === 'demo' ? 'coach_reply_seen_demo' : 'coach_reply_seen_cloud_' + session.userId;
  const [seen, setSeen] = useState<Set<string>>();
  const seenRef = useRef<Set<string> | undefined>(undefined);
  const [target, setTarget] = useState<ISODate>();
  const today = todayISO();
  const demo = useMemo(() => [-1, -8].map((offset) => {
    const date = shiftDate(today, offset);
    return {
      id: 'demo-' + date, date, createdAt: date + 'T17:00:00Z',
      curatorName: lang === 'ru' ? 'Демо-куратор' : 'Demo coach',
      text: lang === 'ru' ? 'Спасибо за отчёт! Продолжай отмечать тренировки в дневнике.' : 'Thanks for the report! Keep logging your workouts in the diary.',
    };
  }), [today, lang]);
  const replies = session.mode === 'demo' ? demo : session.mode === 'cloud' ? data.curatorComments ?? NONE : NONE;
  const groups = useMemo(() => seen ? unreadReplyGroups(replies, seen) : [], [replies, seen]);

  useEffect(() => {
    let active = true;
    seenRef.current = undefined;
    load<unknown>(key, []).then(value => {
      if (!active) return;
      const next = seenReplyIds(value);
      seenRef.current = next;
      setSeen(next);
    });
    return () => { active = false; };
  }, [key]);
  const markRead = (ids: string[]) => {
    const current = seenRef.current;
    if (!current) return false;
    if (ids.every(id => current.has(id))) return true;
    const next = new Set([...current, ...ids]);
    seenRef.current = next;
    setSeen(next);
    void save(key, [...next]);
    return true;
  };
  return <Ctx.Provider value={{ replies, groups, target, selectTarget: setTarget, clearTarget: () => setTarget(undefined), markRead }}>
    {children}
  </Ctx.Provider>;
}

export function CoachReplyBanner({ setSel }: { setSel: (date: ISODate) => void }) {
  const ctx = useContext(Ctx);
  const { f, tx } = useI18n();
  const copy = tx.day.replyInbox;
  const t = useTheme();
  const [expanded, toggle] = useState(false);
  if (!ctx || !ctx.groups.length) return null;
  const count = ctx.groups.reduce((sum, x) => sum + x.count, 0);
  const oneDate = ctx.groups.length === 1;
  const header = oneDate && count === 1 ? copy.single(f.dmy(ctx.groups[0].date)) : copy.title;
  const open = (date: ISODate) => {
    toggle(false);
    setSel(date);
    ctx.selectTarget(date);
  };
  return <View style={{ borderWidth: 1, borderRadius: 15, marginBottom: 12, ...coachSwitchColors(t.dark) }}>
    <Pressable testID="coachReplyBanner" accessibilityRole="button"
      accessibilityLabel={header + ', ' + copy.unread(f.int(count))}
      accessibilityState={oneDate ? undefined : { expanded }}
      onPress={() => oneDate ? open(ctx.groups[0].date) : toggle(v => !v)}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, gap: 8 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><T size={17} color={t.text}>💬</T></View>
      <T bold size={14} style={{ flex: 1, minWidth: 0 }}>{header}</T>
      <View style={{ borderRadius: 16, backgroundColor: t.dark ? '#CAB2E9' : '#604681', minWidth: 23, paddingHorizontal: 6, alignItems: 'center' }}>
        <T bold size={12} color={t.dark ? '#15101E' : '#FFFFFF'} testID="coachReplyCount">{f.int(count)}</T>
      </View>
      <T size={17}>{oneDate ? '›' : expanded ? '⌃' : '⌄'}</T>
    </Pressable>
    {!oneDate && expanded ? <View style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
      {ctx.groups.map(group => <Pressable key={group.date} testID={'coachReplyPick-' + group.date} accessibilityRole="button"
        onPress={() => open(group.date)} style={{ minHeight: 44, borderTopWidth: 1, borderColor: t.line, justifyContent: 'center' }}>
        <Row gap={6}>
          <T size={13} bold style={{ flex: 1, minWidth: 0 }}>{copy.forDate(f.dmy(group.date))}</T>
          <T muted size={12}>{group.count > 1 ? f.int(group.count) + '  ›' : '›'}</T>
        </Row>
      </Pressable>)}
    </View> : null}
  </View>;
}

export function CoachReplyPanel({ date, onScroll }: { date: ISODate; onScroll?: (y: number) => void }) {
  const ctx = useContext(Ctx);
  const { tx, f } = useI18n();
  const t = useTheme();
  const copy = tx.day.replyInbox;
  const all = ctx?.replies;
  const replies = useMemo(() => all?.filter(x => x.date === date) ?? [], [all, date]);
  const [shownDate, show] = useState<ISODate>();
  const y = useRef<number | null>(null);
  const panel = useRef<React.ElementRef<typeof View>>(null);
  const pendingScroll = useRef(false);
  const target = ctx?.target === date;
  const shown = shownDate === date || target;
  useEffect(() => {
    if (!target || !ctx || !replies.length) return;
    const frame = requestAnimationFrame(() => {
      show(date);
      if (!ctx.markRead(replies.map(r => r.id))) return;
      if (Platform.OS === 'web') {
        const node = panel.current as unknown as HTMLElement | null;
        node?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      } else if (y.current != null) onScroll?.(y.current);
      else pendingScroll.current = true;
      ctx.clearTarget();
    });
    return () => cancelAnimationFrame(frame);
  }, [target, ctx, replies, date, onScroll]);
  if (!replies.length) return null;
  return <View ref={panel} onLayout={e => {
    y.current = e.nativeEvent.layout.y;
    if (pendingScroll.current) {
      pendingScroll.current = false;
      onScroll?.(y.current);
    }
  }}
    testID="coachReplyPanel">
    <Card title={shown ? copy.title : undefined} accent={t.violet}>
      {shown ? <>
        <T muted size={12}>{copy.forDate(f.dmy(date))}</T>
        {replies.map(r => <View key={r.id} style={{ paddingTop: 8 }}>
          {r.curatorName ? <T size={12} bold>{r.curatorName}</T> : null}
          <T size={14} testID="coachReplyBody">{r.text}</T>
        </View>)}
      </> : <Pressable testID="coachReplyRead" accessibilityRole="button" onPress={() => ctx?.selectTarget(date)}
        style={{ minHeight: 44, justifyContent: 'center' }}>
        <T size={14} bold>{copy.read} ›</T>
      </Pressable>}
    </Card>
  </View>;
}
