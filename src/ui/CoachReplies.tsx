import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, Pressable, View } from 'react-native';
import { todayISO, type ISODate } from '../core/dates';
import { load, save } from '../data/storage';
import { useStore } from '../data/store';
import { coachReplyInbox, seenReplyIds } from '../data/coachReplyInbox';
import { clientCommentRepliesFor, coachCommentReplyAvailable, sendClientCommentReply, type DayComment } from '../data/cloud';
import { DEMO_REPLY_KEY, demoCoachComments, type ClientCommentReply } from '../core/coachConversation';
import { useAppBackAction } from './AppBack';
import { useI18n } from '../i18n';
import { Btn, Note, Row, T } from './kit';
import { coachSwitchColors } from './palette';
import { useTheme } from './theme';
import { MessageBubble, MessageComposer } from './MessageComposer';
import { conversationTimeline } from '../core/messageComposer';
import { CoachStreamArchive, CoachStreamButton, CoachStreamDemoScope } from './CoachStream';
import { activeStreamPair, coachStreamEnabled } from '../data/coachStream';
import { useMessageDrafts } from './useMessageDrafts';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';

const NONE: DayComment[] = [];
const NO_DATES: ISODate[] = [];
const Ctx = createContext<{
  replies: readonly DayComment[];
  inbox?: ReturnType<typeof coachReplyInbox>;
  target?: ISODate;
  fallbackLinkedAt?: string;
  selectTarget: (date: ISODate) => void;
  clearTarget: () => void;
  markRead: (ids: string[]) => boolean;
  canReply: boolean;
  demoMode: boolean;
  drafts: Record<string, string>;
  setDraft: (id: string, value: string, expected?: string) => void;
  draftUnavailable?: boolean;
} | null>(null);

export function CoachReplyScope({ children }: { children: React.ReactNode }) {
  const { data, session } = useStore();
  const { lang } = useI18n();
  const key = session.mode === 'demo' ? 'coach_reply_seen_demo' : 'coach_reply_seen_cloud_' + session.userId;
  const [seen, setSeen] = useState<Set<string>>();
  const seenRef = useRef<Set<string> | undefined>(undefined);
  const [target, setTarget] = useState<ISODate>();
  const owner = session.mode === 'cloud' && session.role === 'client' && coachStreamEnabled(false)
    ? session.userId : undefined;
  const missingLink = !data.curator;
  const [checkedLink, setCheckedLink] = useState<{ owner: string; linkedAt?: string }>();
  // A cached/onboarded diary can already be visible while its latest pull fails
  // or has not finished. The conversation must not depend on that pull.
  useEffect(() => {
    if (!owner || !missingLink) return;
    let mounted = true, pending = false;
    const check = async () => {
      if (pending) return;
      pending = true;
      try {
        const pair = await activeStreamPair(owner, 'client');
        if (mounted) setCheckedLink({ owner, linkedAt: pair?.linkedAt });
      } catch { /* A transient failure is not confirmation that coaching ended. */ }
      finally { pending = false; }
    };
    void check();
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void check(); }, 60_000);
    return () => { mounted = false; resume.remove(); clearInterval(timer); };
  }, [owner, missingLink, target]);
  const fallbackLinkedAt = checkedLink?.owner === owner ? checkedLink?.linkedAt : undefined;
  const clearTarget = useCallback(() => setTarget(undefined), []);
  const today = todayISO();
  const demo = useMemo(() => demoCoachComments(today, lang === 'ru'), [today, lang]);
  const { drafts, setDraft, draftUnavailable } = useMessageDrafts(session.mode + ":client:" + session.userId);
  const canReply = session.mode === 'demo' || (session.mode === 'cloud' && coachCommentReplyAvailable());
  const replies = session.mode === 'demo' ? demo : session.mode === 'cloud' ? data.curatorComments ?? NONE : NONE;
  const inbox = useMemo(() => seen ? coachReplyInbox(replies, seen) : undefined, [replies, seen]);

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
  const markRead = useCallback((ids: string[]) => {
    const current = seenRef.current;
    if (!current) return false;
    if (ids.every(id => current.has(id))) return true;
    const next = new Set([...current, ...ids]);
    seenRef.current = next;
    setSeen(next);
    void save(key, [...next]);
    return true;
  }, [key]);
  return <Ctx.Provider value={{ replies, inbox, target, fallbackLinkedAt, selectTarget: setTarget, clearTarget, markRead, canReply, demoMode: session.mode === 'demo', drafts, setDraft, draftUnavailable }}>
    <CoachStreamDemoScope>{children}</CoachStreamDemoScope>
  </Ctx.Provider>;
}

/** Route a notification into the same dialog used by the diary header. */
export function useOpenCoachReply() {
  return useContext(Ctx)?.selectTarget;
}

type ReplyAnchor = Awaited<ReturnType<typeof measureDialogAnchor>>;
type OpenReplies = { dates: ISODate[]; date: ISODate; anchor: ReplyAnchor };

export function CoachReplyBanner({compact=false,onReport}: {compact?:boolean; onReport?: (date: ISODate) => void}) {
  const ctx = useContext(Ctx);
  const { data, session } = useStore();
  const demo = session.mode === 'demo';
  if ((demo || session.mode === 'cloud') && coachStreamEnabled(demo)) {
    const count = ctx?.inbox?.unread.reduce((total, item) => total + item.count, 0);
    const linkedAt = data.curator?.linkedAtExact ?? ctx?.fallbackLinkedAt;
    const key = demo ? 'demo' : linkedAt ?? data.curator?.code;
    const canOpenReport = (date: ISODate) => demo || !!data.days[date];
    if (!demo && !data.curator && !ctx?.fallbackLinkedAt) return <CoachStreamArchive role="client" demo={false} onReport={onReport} canOpenReport={canOpenReport} />;
    return <View style={compact ? { flexBasis: 0, flexGrow: 1, minWidth: 0 } : undefined}>
      <CoachStreamButton key={key} role="client" name={data.curator?.name} demo={demo} compact={compact}
        notice={ctx?.target} onNotice={ctx?.clearTarget} count={count} onRead={ctx?.markRead} onReport={onReport}
        canOpenReport={canOpenReport} />
      <CoachStreamArchive role="client" demo={demo} onReport={onReport} canOpenReport={canOpenReport} />
    </View>;
  }
  return <LegacyCoachReplyBanner compact={compact} />;
}

function LegacyCoachReplyBanner({compact=false}: {compact?:boolean}) {
  const ctx = useContext(Ctx);
  const { f, tx } = useI18n();
  const copy = tx.day.replyInbox;
  const t = useTheme();
  const [opened, setOpened] = useState<OpenReplies>();
  const banner = useRef<React.ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const measureBanner = () => measureDialogAnchor(banner.current);
  const groups = ctx?.inbox?.unread ?? [];
  const dates = ctx?.inbox?.dates ?? NO_DATES;
  const noticeDate = ctx?.target;
  const clearTarget = ctx?.clearTarget;
  const hasNoticeDate = noticeDate != null && dates.includes(noticeDate);

  useEffect(() => {
    if (!noticeDate || !hasNoticeDate || !clearTarget) return;
    let active = true;
    const frame = requestAnimationFrame(() => {
      void measureDialogAnchor(banner.current).then(anchor => {
        if (!active) return;
        setOpened(current => ({ dates, date: noticeDate, anchor: current?.anchor ?? anchor }));
        clearTarget();
      });
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [clearTarget, dates, hasNoticeDate, noticeDate]);

  const count = groups.reduce((sum, x) => sum + x.count, 0);
  const header = count === 1 ? copy.single(f.dmy(groups[0].date)) : copy.title;

  return <>
    {dates.length > 0 ? <View ref={banner} collapsable={false} style={{ borderWidth: 1, borderRadius: compact ? 12 : 15, ...(compact ? {flexBasis:0,flexGrow:1,minWidth:0,marginTop:4} : {marginBottom:12}), ...coachSwitchColors(t.dark) }}>
      <Pressable testID="coachReplyBanner" accessibilityRole="button"
        accessibilityLabel={count > 0 ? header + ', ' + copy.unread(f.int(count)) : header}
        onPress={() => {
          if (!dates.length || opened || launching.current || hasNoticeDate) return;
          launching.current = true;
          void measureBanner().then(anchor => {
            launching.current = false;
            setOpened(current => current ?? { dates, date: dates[0], anchor });
          });
        }}
        style={{ flex:compact ? 1 : undefined, minHeight:compact ? 36 : 48, flexDirection:'row', alignItems:'center', paddingHorizontal:compact ? 6 : 10, paddingVertical:compact ? 4 : 8, gap:compact ? 4 : 8 }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><T size={compact ? 13 : 17} color={t.text}>💬</T></View>
        <T bold size={compact ? 12 : 14} style={{ flex: 1, minWidth: 0 }}>{compact ? copy.title : header}</T>
        {count > 0 ? <View style={{ borderRadius: 16, backgroundColor: t.dark ? '#CAB2E9' : '#604681', minWidth: 23, paddingHorizontal: 6, alignItems: 'center' }}>
          <T bold size={12} color={t.dark ? '#15101E' : '#FFFFFF'} testID="coachReplyCount">{f.int(count)}</T>
        </View> : null}
        {!compact ? <T size={17}>›</T> : null}
      </Pressable>
    </View> : null}
    {opened ? <CoachReplyDialog opened={opened} measureBanner={measureBanner}
      onPick={date => setOpened({ ...opened, date })} onClose={() => setOpened(undefined)} /> : null}
  </>;
}

function CoachReplyDialog({ opened, measureBanner, onPick, onClose }: {
  opened: OpenReplies;
  measureBanner: () => Promise<ReplyAnchor>;
  onPick: (date: ISODate) => void;
  onClose: () => void;
}) {
  const { tx, f } = useI18n();
  const copy = tx.day.replyInbox;
  const ctx = useContext(Ctx);
  const markRead = ctx?.markRead;
  const all = ctx?.replies;
  const replies = useMemo(() => all?.filter(r => r.date === opened.date) ?? [], [all, opened.date]);
  const C = tx.messages;
  const t = useTheme();
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [allDates, setAllDates] = useState(false);
  const [selected, setSelected] = useState<{ date: ISODate; id: string; quote: boolean }>();
  const [focus, setFocus] = useState(0);
  const [entries, setEntries] = useState<Record<string, ClientCommentReply[]>>({});
  const [loadError, setLoadError] = useState<ISODate>();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [sendError, setSendError] = useState<string>();
  const ids = replies.map(reply => reply.id).join(',');
  const demo = !!ctx?.demoMode;
  const canReply = !!ctx?.canReply;
  const latest = replies.at(-1);
  const parent = (selected?.date === opened.date ? replies.find(r => r.id === selected.id) : undefined)
    ?? [...replies].reverse().find(r => ctx?.drafts[r.id]?.trim()) ?? latest;
  const text = parent ? ctx?.drafts[parent.id] ?? '' : '';
  const quoted = selected?.date === opened.date && selected.quote && selected.id === parent?.id;
  const timeline = conversationTimeline(replies, entries[opened.date] ?? []);

  useEffect(() => {
    if (!visible || closing || !markRead || !replies.length) return;
    const frame = requestAnimationFrame(() => { markRead(replies.map(reply => reply.id)); });
    return () => cancelAnimationFrame(frame);
  }, [visible, closing, markRead, replies]);
  useEffect(() => {
    if (!canReply || !ids) return;
    const parents = ids.split(',');
    const date = opened.date;
    let live = true;
    const loadThread = () => {
      const req = demo ? load<ClientCommentReply[]>(DEMO_REPLY_KEY, []).then(all => all.filter(r => parents.includes(r.commentId)))
        : clientCommentRepliesFor(parents);
      void req.then(result => {
        if (!live) return;
        setEntries(prev => ({ ...prev, [date]: [...new Map([...result, ...(prev[date] ?? [])].map(r => [r.id, r])).values()] }));
        setLoadError(previous => previous === date ? undefined : previous);
      }).catch(() => { if (live) setLoadError(date); });
    };
    loadThread();
    return () => { live = false; };
  }, [canReply, demo, ids, opened.date, refresh]);

  const pickParent = (id: string, quote: boolean) => {
    if (pending.current) return;
    setSelected({ date: opened.date, id, quote });
    setSendError(undefined);
    if (quote) setFocus(v => v + 1);
  };
  useAppBackAction(!!quoted, () => {
    if (pending.current) return;
    Keyboard.dismiss();
    if (parent) pickParent(parent.id, false);
  }, 30);
  const send = async () => {
    const value = text.trim();
    if (!ctx || !parent || !value || pending.current) return;
    const { id, date } = parent;
    pending.current = true;
    setBusy(true);
    setSendError(undefined);
    try {
      let entry: ClientCommentReply;
      if (demo) {
        const now = new Date().toISOString();
        entry = { id: now, commentId: id, text: value, createdAt: now };
        const previous = await load<ClientCommentReply[]>(DEMO_REPLY_KEY, []);
        if (!(await save(DEMO_REPLY_KEY, [...previous, entry]))) throw new Error('Demo could not save');
      } else entry = await sendClientCommentReply(id, value);
      setEntries(prev => ({ ...prev, [date]: [...new Map([...(prev[date] ?? []), entry].map(r => [r.id, r])).values()] }));
      ctx.setDraft(id, '', text);
      setSelected({ date, id, quote: false });
      Keyboard.dismiss();
    } catch {
      setSendError(id);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const requestClose = () => setClosing(true);
  const dates = opened.dates.filter(date => date !== opened.date);
  return <AnchoredDataDialog anchor={opened.anchor} measureAnchor={measureBanner} closing={closing}
    requestClose={requestClose} requestSystemClose={() => {
      if (quoted && parent) { Keyboard.dismiss(); pickParent(parent.id, false); } else requestClose();
    }} onClosed={onClose} onOpened={() => setVisible(true)}
    testID="coachReplyDialog" contentKey={opened.date} dismissOnBackdrop
    footer={canReply && parent ? <MessageComposer key={parent.id} text={text}
      onText={value => {
        if (selected?.id !== parent.id) setSelected({ date: opened.date, id: parent.id, quote: false });
        ctx?.setDraft(parent.id, value);
      }}
      onSend={send} inputID="clientReplyInput" sendID="clientReplySend" placeholder={copy.responsePlaceholder}
      sendLabel={copy.sendResponse} busy={busy} error={sendError === parent.id ? C.sendFailed : undefined}
      draftUnavailable={ctx?.draftUnavailable} focusSignal={quoted ? focus : 0}
      quote={quoted || (parent.id !== latest?.id) ? parent.text : undefined}
      onClearQuote={quoted || parent.id !== latest?.id ? () => pickParent(latest?.id ?? parent.id, false) : undefined} /> : undefined}
    header={<>
      <Row gap={8} style={{ alignItems: 'center' }}>
        <T bold size={18} style={{ flex: 1, minWidth: 0 }}>{copy.title}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={copy.close} testID="coachReplyClose" onPress={requestClose}
          style={{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }}>
          <T size={24}>×</T>
        </Pressable>
      </Row>
      <T muted size={13} testID="coachReplyDialogDate">{C.reportFor(f.dmy(opened.date))}</T>
    </>}>
    {timeline.map(item => item.kind === 'coach'
      ? <MessageBubble key={'coach-' + item.value.id} name={item.value.curatorName} text={item.value.text}
        time={item.value.createdAt} own={false} textID="coachReplyDialogBody" timeID="coachReplyDialogTime"
        onSwipeReply={canReply && !busy ? () => pickParent(item.value.id, true) : undefined}>
        {canReply ? <Btn small kind="link" title={C.reply} testID="clientReplyOpen" disabled={busy}
          onPress={() => pickParent(item.value.id, true)} /> : null}
      </MessageBubble>
      : <MessageBubble key={'client-' + item.value.id} name={copy.yourResponse} text={item.value.text} time={item.value.createdAt}
        own textID="clientReplySent" timeID="clientReplySentTime" />)}
    {replies.length === 0 ? <T muted size={14}>{copy.unavailable}</T> : null}
    {loadError === opened.date ? <><Note>{copy.responseLoadFailed}</Note>
      <Btn small kind="link" title={C.retry} onPress={() => setRefresh(v => v + 1)} /></> : null}
    {dates.length ? <View style={{ gap: 5, marginTop: 4, borderTopWidth: 1, borderColor: t.line, paddingTop: 4 }}>
      {dates.length > 3 ? <Btn small kind="link" title={allDates ? C.hideDates : C.otherDates} onPress={() => setAllDates(v => !v)} /> : <T muted size={12}>{C.otherDates}</T>}
      {(dates.length <= 3 || allDates) ? dates.map(date =>
        <Btn key={date} small title={C.reportFor(f.dmy(date))} testID={'coachReplyPick-' + date} disabled={busy}
          onPress={() => { setSendError(undefined); onPick(date); }} />) : null}
    </View> : null}
    {demo ? <T size={11} muted>{copy.responseDemo}</T> : null}
  </AnchoredDataDialog>;
}
